import Anthropic from "@anthropic-ai/sdk";
import { AIError, mapHttpStatus } from "./errors";
import { mapAnthropicError } from "./providers/anthropic";
import { recordTrace, redactErrorDetail } from "./trace";
import { EMPTY_USAGE, estimateTokens, fromAnthropicUsage, fromOpenAIUsage, type TokenUsage } from "../cost";

/**
 * Provider-neutral chat interface with tool calling, used by the generation agent and the verifier.
 * Every HTTP attempt is traced (tokens, latency, status) via recordTrace.
 */
export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the tool input (from zod via z.toJSONSchema). */
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON text produced by the model — untrusted, validated by the tool registry. */
  arguments: string;
}

export type ChatMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface ChatRequest {
  system: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  /** Ask for a single JSON object (used without tools, e.g. by the verifier). */
  json?: boolean;
  /** Trace label (e.g. "agent_step", "verify"). */
  operation: string;
  /** Epoch ms after which no rate-limit waiting is allowed (the agent's time budget). */
  deadline?: number;
}

export interface ChatResponse {
  text: string;
  toolCalls: ToolCall[];
  usage: TokenUsage;
  finishReason: string | null;
}

export interface ChatModel {
  readonly provider: "anthropic" | "openai-compatible" | "demo";
  readonly model: string;
  readonly isDemo: boolean;
  chat(req: ChatRequest): Promise<ChatResponse>;
}

type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- OpenAI-compatible

/** Rate-limit state per endpoint + model, learned from x-ratelimit-* response headers (Groq, OpenAI). */
const rateState = new Map<string, { remainingTokens: number; resetAt: number }>();
export function resetRateStateForTests() {
  rateState.clear();
}

/** Parses durations such as "7.66s", "1m2.5s", "120ms", "2h". */
export function parseDuration(v: string | null): number | null {
  if (!v) return null;
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (const m of v.matchAll(re)) {
    matched = true;
    const n = Number(m[1]);
    total += m[2] === "ms" ? n : m[2] === "s" ? n * 1000 : m[2] === "m" ? n * 60_000 : n * 3_600_000;
  }
  if (matched) return Math.ceil(total);
  const secs = Number(v);
  return Number.isFinite(secs) ? Math.ceil(secs * 1000) : null;
}

export interface OpenAIChatOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
  fetchImpl?: typeof fetch;
  sleep?: Sleep;
  /** Retries after HTTP 429 (waiting Retry-After each time). */
  maxRateLimitRetries?: number;
  /** Longest single wait for a rate limit. */
  maxWaitMs?: number;
  /** Delay before the single retry of a transient 5xx. */
  retryDelayMs?: number;
  /** Expected output tokens used when pacing against the remaining per-minute token budget. */
  expectedOutputTokens?: number;
}

export class OpenAIChatModel implements ChatModel {
  readonly provider = "openai-compatible" as const;
  readonly isDemo = false;
  readonly model: string;
  private o: Required<Omit<OpenAIChatOptions, "fetchImpl" | "sleep">> & { fetchImpl: typeof fetch; sleep: Sleep };

  constructor(opts: OpenAIChatOptions) {
    this.model = opts.model;
    this.o = {
      baseUrl: "https://api.openai.com/v1",
      timeoutMs: 90_000,
      maxOutputTokens: 8192,
      maxRateLimitRetries: 3,
      maxWaitMs: 60_000,
      retryDelayMs: 2000,
      expectedOutputTokens: 1500,
      ...opts,
      fetchImpl: opts.fetchImpl ?? fetch,
      sleep: opts.sleep ?? realSleep,
    };
  }

  private get key() {
    return `${this.o.baseUrl}|${this.model}`;
  }

  /** Waits before a call that would exceed the remaining per-minute token budget (if known). */
  private async pace(estimate: number, deadline?: number) {
    const st = rateState.get(this.key);
    if (!st) return;
    const now = Date.now();
    if (now >= st.resetAt || st.remainingTokens >= estimate) return;
    const wait = st.resetAt - now + 250;
    if (wait > this.o.maxWaitMs || (deadline !== undefined && now + wait > deadline)) return; // let the provider decide
    console.warn(`[rtta] pacing ${this.model}: ${st.remainingTokens} tokens left this minute, waiting ${wait} ms`);
    await this.o.sleep(wait);
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const body = this.body(req);
    const estimate = estimateTokens(JSON.stringify(body)) + this.o.expectedOutputTokens;
    let rateRetries = 0;
    let transientRetried = false;
    for (let attempt = 1; ; attempt++) {
      await this.pace(estimate, req.deadline);
      try {
        return await this.attempt(body, req.operation, attempt);
      } catch (err) {
        if (!(err instanceof AIError)) throw err;
        if (err.code === "rate_limited" && rateRetries < this.o.maxRateLimitRetries) {
          const wait = retryAfter(err.detail) ?? 5_000;
          const tooLate = req.deadline !== undefined && Date.now() + wait > req.deadline;
          if (wait <= this.o.maxWaitMs && !tooLate) {
            rateRetries++;
            console.warn(`[rtta] rate limited (${this.model}), retry ${rateRetries}/${this.o.maxRateLimitRetries} in ${wait} ms`);
            await this.o.sleep(wait);
            continue;
          }
        }
        if (err.code === "provider_error" && !transientRetried && /^HTTP (500|502|503|529)\b/.test(err.detail ?? "")) {
          transientRetried = true;
          await this.o.sleep(this.o.retryDelayMs);
          continue;
        }
        throw err;
      }
    }
  }

  private body(req: ChatRequest) {
    const messages: Record<string, unknown>[] = [{ role: "system", content: req.system }];
    for (const m of req.messages) {
      if (m.role === "user") messages.push({ role: "user", content: m.content });
      else if (m.role === "assistant")
        messages.push({
          role: "assistant",
          content: m.content || null,
          ...(m.toolCalls.length
            ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments } })) }
            : {}),
        });
      else messages.push({ role: "tool", tool_call_id: m.toolCallId, content: m.content });
    }
    return {
      model: this.model,
      temperature: 0.2,
      max_completion_tokens: this.o.maxOutputTokens,
      messages,
      ...(req.tools?.length
        ? {
            tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })),
            tool_choice: "auto",
          }
        : {}),
      ...(req.json && !req.tools?.length ? { response_format: { type: "json_object" } } : {}),
    };
  }

  private async attempt(body: object, operation: string, attempt: number): Promise<ChatResponse> {
    const started = Date.now();
    let usage: TokenUsage = EMPTY_USAGE;
    let finishReason: string | null = null;
    let httpStatus: number | null = null;
    const trace = (status: string, detail?: string) =>
      recordTrace({
        operation, attempt, provider: this.provider, model: this.model, status, finishReason, latencyMs: Date.now() - started, ...usage,
        ...(status === "ok" ? {} : { httpStatus, errorDetail: redactErrorDetail(detail) }),
      });
    try {
      let res: Response;
      try {
        res = await this.o.fetchImpl(`${this.o.baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.o.apiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.o.timeoutMs),
        });
      } catch (err) {
        const name = (err as Error)?.name;
        if (name === "TimeoutError" || name === "AbortError") throw new AIError("timeout", String(err));
        throw new AIError("provider_error", `Network error: ${String(err)}`);
      }
      this.learnRateLimit(res.headers);
      httpStatus = res.ok ? null : res.status;
      if (!res.ok) {
        const text = (await res.text().catch(() => "")).slice(0, 800);
        // Groq: the model produced a malformed tool call — recoverable by the agent loop.
        if (res.status === 400 && /tool_use_failed|Failed to call a function|failed_generation/i.test(text))
          throw new AIError("invalid_response", `tool_use_failed: ${text.slice(0, 300)}`);
        const ra = res.headers.get("retry-after");
        throw mapHttpStatus(res.status, ra ? `retry-after=${ra}; ${text}` : text);
      }
      let json: {
        choices?: {
          message?: { content?: string | null; refusal?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] };
          finish_reason?: string;
        }[];
        usage?: unknown;
      };
      try {
        json = await res.json();
      } catch {
        throw new AIError("invalid_response", "Provider returned non-JSON body");
      }
      usage = fromOpenAIUsage(json.usage);
      const choice = json.choices?.[0];
      finishReason = choice?.finish_reason ?? null;
      if (choice?.message?.refusal) throw new AIError("refused", choice.message.refusal);
      if (finishReason === "length") throw new AIError("invalid_response", "Output truncated (length)");
      const toolCalls = (choice?.message?.tool_calls ?? []).map((c, i) => ({
        id: c.id || `call_${i}`,
        name: c.function?.name ?? "",
        arguments: c.function?.arguments ?? "",
      }));
      const out = { text: choice?.message?.content ?? "", toolCalls, usage, finishReason };
      if (!out.text && toolCalls.length === 0) throw new AIError("invalid_response", "Empty completion");
      trace("ok");
      return out;
    } catch (err) {
      const e = err instanceof AIError ? err : new AIError("provider_error", String(err));
      trace(e.code, e.detail ?? e.message);
      throw e;
    }
  }

  private learnRateLimit(h: Headers) {
    const remaining = Number(h.get("x-ratelimit-remaining-tokens"));
    const reset = parseDuration(h.get("x-ratelimit-reset-tokens"));
    if (h.get("x-ratelimit-remaining-tokens") !== null && Number.isFinite(remaining) && reset !== null)
      rateState.set(this.key, { remainingTokens: remaining, resetAt: Date.now() + reset });
  }
}

/** Parses "retry-after=<seconds>" recorded in the error detail. */
function retryAfter(detail?: string): number | null {
  const m = detail?.match(/^retry-after=(\d+(?:\.\d+)?)/);
  return m ? Math.ceil(Number(m[1]) * 1000) + 250 : null;
}

// ---------------------------------------------------------------- Anthropic

export class AnthropicChatModel implements ChatModel {
  readonly provider = "anthropic" as const;
  readonly isDemo = false;
  private client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
    timeoutMs = 90_000,
    client?: Anthropic,
    private maxOutputTokens = 8192,
  ) {
    this.client = client ?? new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 2 });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const started = Date.now();
    let usage: TokenUsage = EMPTY_USAGE;
    let finishReason: string | null = null;
    const trace = (status: string, err?: unknown, detail?: string) =>
      recordTrace({
        operation: req.operation, attempt: 1, provider: this.provider, model: this.model, status, finishReason, latencyMs: Date.now() - started, ...usage,
        ...(status === "ok" ? {} : { httpStatus: typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : null, errorDetail: redactErrorDetail(detail) }),
      });
    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxOutputTokens,
        system: req.json ? `${req.system}\n\nRespond with ONLY one JSON object.` : req.system,
        messages: toAnthropicMessages(req.messages),
        ...(req.tools?.length
          ? { tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as Anthropic.Tool.InputSchema })) }
          : {}),
      });
      usage = fromAnthropicUsage(response.usage);
      finishReason = response.stop_reason ?? null;
      if (response.stop_reason === "refusal") throw new AIError("refused", "Model refused");
      if (response.stop_reason === "max_tokens") throw new AIError("invalid_response", "Output truncated (max_tokens)");
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
      const toolCalls = response.content.flatMap((b) =>
        b.type === "tool_use" ? [{ id: b.id, name: b.name, arguments: JSON.stringify(b.input ?? {}) }] : [],
      );
      trace("ok");
      return { text, toolCalls, usage, finishReason };
    } catch (err) {
      const mapped = mapAnthropicError(err);
      trace(mapped.code, err, mapped.detail ?? mapped.message);
      throw mapped;
    }
  }
}

/** Converts neutral messages to Anthropic's alternating user/assistant format with tool_use/tool_result blocks. */
export function toAnthropicMessages(messages: ChatMessage[]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  const pushUserBlock = (block: Anthropic.ContentBlockParam) => {
    const last = out[out.length - 1];
    if (last?.role === "user" && Array.isArray(last.content)) last.content.push(block);
    else out.push({ role: "user", content: [block] });
  };
  for (const m of messages) {
    if (m.role === "user") pushUserBlock({ type: "text", text: m.content });
    else if (m.role === "tool") pushUserBlock({ type: "tool_result", tool_use_id: m.toolCallId, content: m.content });
    else {
      const content: Anthropic.ContentBlockParam[] = [];
      if (m.content) content.push({ type: "text", text: m.content });
      for (const c of m.toolCalls) {
        let input: unknown = {};
        try {
          input = JSON.parse(c.arguments || "{}");
        } catch {
          input = {};
        }
        content.push({ type: "tool_use", id: c.id, name: c.name, input });
      }
      out.push({ role: "assistant", content: content.length ? content : [{ type: "text", text: "(no content)" }] });
    }
  }
  return out;
}
