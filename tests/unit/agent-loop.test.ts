import { describe, expect, it, vi } from "vitest";
import type { ToolCall } from "@/src/ai/chat";
import { AIError } from "@/src/ai/errors";
import { budgetFromEnv, runAgent, type Budget } from "@/src/agent/loop";
import type { ToolOutcome } from "@/src/agent/tools";
import { reply, scriptedModel } from "../fixtures";

const ok = (terminal?: ToolOutcome["terminal"]): ToolOutcome => ({ ok: true, content: "{}", terminal });
const budget = (b: Partial<Budget> = {}): Budget => ({ maxSteps: 8, maxTokens: 60_000, maxMs: 300_000, ...b });
const base = { system: "s", task: "t", tools: [] };

describe("agent loop (component 2)", () => {
  it("stops exactly at maxSteps when the model never finishes", async () => {
    const model = scriptedModel(() => reply([["get_requirement", {}]]));
    const r = await runAgent({ ...base, model, execute: async () => ok(), budget: budget({ maxSteps: 3 }) });
    expect(r.stopReason).toBe("max_steps");
    expect(r.steps).toBe(3);
    expect(model.requests).toHaveLength(3);
  });

  it("stops at the token budget using provider-reported usage", async () => {
    const model = scriptedModel(() => reply([["get_requirement", {}]], 400));
    const r = await runAgent({ ...base, model, execute: async () => ok(), budget: budget({ maxTokens: 1000 }) });
    expect(r.stopReason).toBe("token_budget");
    expect(r.steps).toBe(3); // 400 + 400 + 400 ≥ 1000 → no 4th step
    expect(r.budgetTokens).toBe(1200);
    expect(r.budgetTokensEstimated).toBe(false);
    expect(r.usage.inputTokens).toBe(1200);
  });

  it("estimates tokens from text length when the provider reports no usage", async () => {
    const model = scriptedModel(() => ({ ...reply([["get_requirement", {}]]), usage: { inputTokens: "не повідомлено", outputTokens: "не повідомлено", cachedInputTokens: "не повідомлено", uncachedInputTokens: "не повідомлено", reasoningTokens: "не повідомлено" } }));
    const r = await runAgent({ ...base, model, execute: async () => ok(), budget: budget({ maxSteps: 2 }) });
    expect(r.budgetTokensEstimated).toBe(true);
    expect(r.budgetTokens).toBeGreaterThan(0);
    expect(r.usage.inputTokens).toBe("не повідомлено");
  });

  it("stops at the time budget", async () => {
    let t = 0;
    const model = scriptedModel(() => {
      t += 4000;
      return reply([["get_requirement", {}]]);
    });
    const r = await runAgent({ ...base, model, execute: async () => ok(), budget: budget({ maxMs: 10_000 }), now: () => t });
    expect(r.stopReason).toBe("time_budget");
    expect(r.steps).toBe(3);
    expect(model.requests[0].deadline).toBe(10_000);
  });

  it("ends on a successful terminal tool (finished / flagged) and not on a failed one", async () => {
    const model = scriptedModel((_r, step) => (step < 2 ? reply([["finish", {}]]) : reply([["flag_requirement", {}]])));
    let n = 0;
    const execute = async (c: ToolCall): Promise<ToolOutcome> =>
      ++n === 1 ? { ok: false, content: '{"error":{"code":"nothing_saved"}}', terminal: "finished" } : c.name === "finish" ? ok("finished") : ok("flagged");
    const r = await runAgent({ ...base, model, execute });
    expect(r.stopReason).toBe("finished");
    expect(r.steps).toBe(2);
    expect(r.invalidToolCalls).toBe(1);

    const flagModel = scriptedModel(() => reply([["flag_requirement", {}]]));
    expect((await runAgent({ ...base, model: flagModel, execute: async () => ok("flagged") })).stopReason).toBe("flagged");
  });

  it("feeds tool errors back to the model and continues", async () => {
    const model = scriptedModel((_r, step) => (step === 0 ? reply([["save_test_cases", "{bad json"]]) : reply([["finish", {}]])));
    const execute = vi.fn(async (c: ToolCall): Promise<ToolOutcome> =>
      c.name === "finish" ? ok("finished") : { ok: false, content: '{"error":{"code":"invalid_json"}}' },
    );
    const r = await runAgent({ ...base, model, execute });
    expect(r.stopReason).toBe("finished");
    const second = model.requests[1].messages;
    expect(second.at(-1)).toMatchObject({ role: "tool", name: "save_test_cases", content: expect.stringContaining("invalid_json") });
    expect(r.toolCalls).toBe(2);
    expect(r.invalidToolCalls).toBe(1);
  });

  it("nudges once after a reply without tool calls and stops after the second (no_tool_call)", async () => {
    const model = scriptedModel(() => ({ ...reply([]), text: "Here are some tests…" }));
    const r = await runAgent({ ...base, model, execute: async () => ok() });
    expect(r.stopReason).toBe("no_tool_call");
    expect(r.steps).toBe(2);
    expect(model.requests[1].messages.at(-1)).toMatchObject({ role: "user", content: expect.stringContaining("through the tools") });
  });

  it("recovers from a malformed reply twice, then stops with the error", async () => {
    const model = scriptedModel(() => {
      throw new AIError("invalid_response", "tool_use_failed: bad");
    });
    const r = await runAgent({ ...base, model, execute: async () => ok() });
    expect(r.stopReason).toBe("error");
    expect(r.steps).toBe(3);
    expect(r.error?.code).toBe("invalid_response");
    expect(r.invalidToolCalls).toBe(2);
  });

  it("stops on a provider error without retrying it in the loop", async () => {
    const model = scriptedModel(() => {
      throw new AIError("auth");
    });
    const r = await runAgent({ ...base, model, execute: async () => ok() });
    expect(r).toMatchObject({ stopReason: "error", steps: 1 });
  });

  it("answers but does not execute tool calls after a terminal one in the same reply", async () => {
    const model = scriptedModel(() => reply([["finish", {}], ["save_test_cases", {}]]));
    const execute = vi.fn(async () => ok("finished"));
    const r = await runAgent({ ...base, model, execute });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(r.messages.at(-1)).toMatchObject({ role: "tool", content: expect.stringContaining("run_ended") });
  });

  it("reads budgets from the environment", () => {
    expect(budgetFromEnv({ AGENT_MAX_STEPS: "5", AGENT_MAX_TOKENS: "x" })).toEqual({ maxSteps: 5, maxTokens: 60_000, maxMs: 300_000 });
  });
});
