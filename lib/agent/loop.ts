import type { ChatMessage, ChatModel, ToolCall, ToolSpec } from "../ai/chat";
import { AIError } from "../ai/errors";
import { withTraceContext } from "../ai/trace";
import { EMPTY_USAGE, addUsage, estimateTokens, knownTotal, type TokenUsage } from "../ai/usage";
import type { StopReason } from "../domain";
import type { ToolOutcome } from "./tools";

/**
 * Custom agent loop (component ②), written from scratch: call the model, execute its tool calls, feed the
 * results back, repeat — until a terminal tool succeeds or a budget (steps, tokens, wall-clock time) is hit.
 */
export interface Budget {
  maxSteps: number;
  maxTokens: number;
  maxMs: number;
}

export const DEFAULT_BUDGET: Budget = { maxSteps: 8, maxTokens: 60_000, maxMs: 300_000 };

export function budgetFromEnv(env: Record<string, string | undefined> = process.env): Budget {
  const n = (v: string | undefined, d: number) => (Number(v) > 0 ? Number(v) : d);
  return {
    maxSteps: n(env.AGENT_MAX_STEPS, DEFAULT_BUDGET.maxSteps),
    maxTokens: n(env.AGENT_MAX_TOKENS, DEFAULT_BUDGET.maxTokens),
    maxMs: n(env.AGENT_MAX_MS, DEFAULT_BUDGET.maxMs),
  };
}

export interface LoopResult {
  stopReason: StopReason;
  steps: number;
  /** Provider-reported usage summed over steps ("не повідомлено" if any step lacked it). */
  usage: TokenUsage;
  /** Tokens counted against the budget (estimated for steps without reported usage). */
  budgetTokens: number;
  budgetTokensEstimated: boolean;
  toolCalls: number;
  invalidToolCalls: number;
  durationMs: number;
  error?: AIError;
  messages: ChatMessage[];
}

export interface RunAgentOptions {
  model: ChatModel;
  system: string;
  task: string;
  tools: ToolSpec[];
  execute: (call: ToolCall) => Promise<ToolOutcome>;
  budget?: Budget;
  now?: () => number;
}

const NUDGE =
  "You must act through the tools. Call save_test_cases with the test cases, flag_requirement if the text is not a testable requirement, or finish when done.";

export async function runAgent(opts: RunAgentOptions): Promise<LoopResult> {
  const budget = opts.budget ?? DEFAULT_BUDGET;
  const now = opts.now ?? Date.now;
  const start = now();
  const messages: ChatMessage[] = [{ role: "user", content: opts.task }];
  let steps = 0;
  let usage: TokenUsage = { ...EMPTY_USAGE, inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, uncachedInputTokens: 0, reasoningTokens: 0 };
  let budgetTokens = 0;
  let estimated = false;
  let toolCalls = 0;
  let invalidToolCalls = 0;
  let noToolReplies = 0;
  let badReplies = 0;

  const done = (stopReason: StopReason, error?: AIError): LoopResult => ({
    stopReason,
    steps,
    usage,
    budgetTokens,
    budgetTokensEstimated: estimated,
    toolCalls,
    invalidToolCalls,
    durationMs: now() - start,
    error,
    messages,
  });

  for (;;) {
    if (steps >= budget.maxSteps) return done("max_steps");
    if (budgetTokens >= budget.maxTokens) return done("token_budget");
    if (now() - start >= budget.maxMs) return done("time_budget");
    steps += 1;

    const promptChars = opts.system.length + JSON.stringify(messages).length + JSON.stringify(opts.tools).length;
    let res;
    try {
      res = await withTraceContext({ step: steps }, () =>
        opts.model.chat({ system: opts.system, messages, tools: opts.tools, operation: "agent_step", deadline: start + budget.maxMs }),
      );
    } catch (err) {
      const e = err instanceof AIError ? err : new AIError("provider_error", String(err));
      // A malformed reply (e.g. a broken tool call) is recoverable twice; anything else ends the run.
      if (e.code === "invalid_response" && badReplies < 2) {
        badReplies += 1;
        invalidToolCalls += /tool_use_failed/.test(e.detail ?? "") ? 1 : 0;
        budgetTokens += estimateTokens(" ".repeat(promptChars));
        estimated = true;
        usage = addUsage(usage, EMPTY_USAGE);
        messages.push({ role: "user", content: `Your last reply could not be used (${e.detail?.slice(0, 200) ?? e.code}). ${NUDGE} Arguments must be valid JSON.` });
        continue;
      }
      return done("error", e);
    }

    usage = addUsage(usage, res.usage);
    const reported = knownTotal(res.usage);
    if (reported !== null) budgetTokens += reported;
    else {
      budgetTokens += estimateTokens(" ".repeat(promptChars)) + estimateTokens(res.text + JSON.stringify(res.toolCalls));
      estimated = true;
    }

    messages.push({ role: "assistant", content: res.text, toolCalls: res.toolCalls });
    if (res.toolCalls.length === 0) {
      noToolReplies += 1;
      if (noToolReplies >= 2) return done("no_tool_call");
      messages.push({ role: "user", content: NUDGE });
      continue;
    }

    let terminal: ToolOutcome["terminal"];
    for (const call of res.toolCalls) {
      // After a terminal tool, remaining calls of the same reply are answered but not executed.
      const outcome: ToolOutcome = terminal
        ? { ok: false, content: JSON.stringify({ error: { code: "run_ended", message: "The run already ended." } }) }
        : await opts.execute(call);
      if (!terminal) {
        toolCalls += 1;
        if (!outcome.ok) invalidToolCalls += 1;
      }
      messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: outcome.content });
      if (outcome.ok && outcome.terminal) terminal = outcome.terminal;
    }
    if (terminal) return done(terminal);
  }
}
