import { pricingFor } from "./models";

/**
 * Token accounting and cost per model call. A provider that does not report a field gets NOT_REPORTED —
 * never 0, so missing data cannot be mistaken for "no tokens" (e.g. cached tokens on Groq).
 */
export const NOT_REPORTED = "не повідомлено" as const;
export type Reported = number | typeof NOT_REPORTED;

export interface TokenUsage {
  /** All prompt/input tokens of the call (cached + uncached). */
  inputTokens: Reported;
  outputTokens: Reported;
  /** Input tokens served from the provider's prompt cache. */
  cachedInputTokens: Reported;
  uncachedInputTokens: Reported;
  /** Hidden reasoning tokens (subset of output) when the provider reports them. */
  reasoningTokens: Reported;
}

export const EMPTY_USAGE: TokenUsage = {
  inputTokens: NOT_REPORTED,
  outputTokens: NOT_REPORTED,
  cachedInputTokens: NOT_REPORTED,
  uncachedInputTokens: NOT_REPORTED,
  reasoningTokens: NOT_REPORTED,
};

const num = (v: unknown): Reported => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : NOT_REPORTED);
const isNum = (v: Reported): v is number => typeof v === "number";

/** OpenAI-style `usage` (OpenAI, Groq, Gemini, OpenRouter, Ollama). */
export function fromOpenAIUsage(u: unknown): TokenUsage {
  if (!u || typeof u !== "object") return { ...EMPTY_USAGE };
  const o = u as Record<string, unknown>;
  const details = (o.prompt_tokens_details ?? o.input_tokens_details) as Record<string, unknown> | undefined;
  const outDetails = (o.completion_tokens_details ?? o.output_tokens_details) as Record<string, unknown> | undefined;
  const input = num(o.prompt_tokens ?? o.input_tokens);
  const cached = num(details?.cached_tokens);
  return {
    inputTokens: input,
    outputTokens: num(o.completion_tokens ?? o.output_tokens),
    cachedInputTokens: cached,
    uncachedInputTokens: isNum(input) && isNum(cached) ? Math.max(0, input - cached) : NOT_REPORTED,
    reasoningTokens: num(outDetails?.reasoning_tokens),
  };
}

/**
 * Anthropic `usage`: `input_tokens` excludes cache reads/writes, so total input =
 * input_tokens + cache_read_input_tokens + cache_creation_input_tokens.
 */
export function fromAnthropicUsage(u: unknown): TokenUsage {
  if (!u || typeof u !== "object") return { ...EMPTY_USAGE };
  const o = u as Record<string, unknown>;
  const uncachedBase = num(o.input_tokens);
  const read = num(o.cache_read_input_tokens);
  const created = num(o.cache_creation_input_tokens);
  const cacheKnown = isNum(read) && isNum(created);
  return {
    // Without cache fields the reported input_tokens is the whole prompt; the cache split stays unknown.
    inputTokens: isNum(uncachedBase) ? (cacheKnown ? uncachedBase + read + created : uncachedBase) : NOT_REPORTED,
    outputTokens: num(o.output_tokens),
    cachedInputTokens: read,
    uncachedInputTokens: isNum(uncachedBase) && cacheKnown ? uncachedBase + created : NOT_REPORTED,
    reasoningTokens: NOT_REPORTED,
  };
}

/** Tokens that count against a budget; unreported fields are estimated from text length by the caller. */
export function knownTotal(u: TokenUsage): number | null {
  if (!isNum(u.inputTokens) || !isNum(u.outputTokens)) return null;
  return u.inputTokens + u.outputTokens;
}

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  const add = (x: Reported, y: Reported): Reported => (isNum(x) && isNum(y) ? x + y : NOT_REPORTED);
  return {
    inputTokens: add(a.inputTokens, b.inputTokens),
    outputTokens: add(a.outputTokens, b.outputTokens),
    cachedInputTokens: add(a.cachedInputTokens, b.cachedInputTokens),
    uncachedInputTokens: add(a.uncachedInputTokens, b.uncachedInputTokens),
    reasoningTokens: add(a.reasoningTokens, b.reasoningTokens),
  };
}

/** Rough token estimate (~4 characters per token) used only for pacing and as a budget fallback. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** Cost in USD from PRICING in src/models.ts; NOT_REPORTED when no verified price or token count exists. */
export function costUsd(model: string, u: TokenUsage): Reported {
  const p = pricingFor(model);
  if (!p || typeof u.outputTokens !== "number") return NOT_REPORTED;
  if (typeof u.cachedInputTokens === "number" && typeof u.uncachedInputTokens === "number" && p.cachedInputPerMTok !== undefined)
    return (u.uncachedInputTokens * p.inputPerMTok + u.cachedInputTokens * p.cachedInputPerMTok + u.outputTokens * p.outputPerMTok) / 1e6;
  if (typeof u.inputTokens !== "number") return NOT_REPORTED;
  return (u.inputTokens * p.inputPerMTok + u.outputTokens * p.outputPerMTok) / 1e6;
}
