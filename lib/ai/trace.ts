import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import { pricingFor } from "./models";
import { NOT_REPORTED, type Reported, type TokenUsage } from "./usage";

/**
 * One JSON line per model call attempt (successful or not). Written to:
 *   RTTA_TRACE_FILE            — explicit file (the eval runner points this at docs/traces/<run>.jsonl)
 *   data/traces/calls.jsonl    — default for the running app (git-ignored)
 * Nothing is written under Vitest (NODE_ENV=test) unless RTTA_TRACE_FILE is set; in-process listeners
 * (used by tests and the agent loop) always receive the records.
 * Traces contain token counts, timing and ids — never API keys or prompt text. Failed attempts also carry the
 * HTTP status and a short, redacted excerpt of the provider's error body (errorDetail) for diagnosis.
 */
export interface CallTrace extends TokenUsage {
  ts: string;
  runId: string | null;
  requirementCode: string | null;
  role: string;
  operation: string;
  step: number | null;
  attempt: number;
  provider: string;
  model: string;
  status: string;
  finishReason: string | null;
  latencyMs: number;
  /** HTTP status of a failed attempt (null on success or when no response was received). */
  httpStatus?: number | null;
  /** Failed attempts only: first 300 characters of the error, with anything key-like redacted. */
  errorDetail?: string | null;
  costUsd: Reported;
}

/** Shortens a provider error for a trace and removes anything that looks like a credential. */
export function redactErrorDetail(detail: string | undefined | null): string | null {
  if (!detail) return null;
  return detail
    .replace(/\b(gsk|sk|sk-ant|xai|AIza)[-_A-Za-z0-9]{8,}/g, "[redacted]") // credential-like tokens
    .replace(/(Bearer\s+)\S+/gi, "$1[redacted]")
    .replace(/\borg_[A-Za-z0-9]+/g, "org_[redacted]") // account identifiers in provider error messages
    .replace(/\s+/g, " ")
    .slice(0, 300);
}

export interface TraceContext {
  runId?: string;
  requirementCode?: string;
  role?: string;
  step?: number;
}

const store = new AsyncLocalStorage<TraceContext>();
const listeners = new Set<(t: CallTrace) => void>();

export function withTraceContext<T>(ctx: TraceContext, fn: () => Promise<T>): Promise<T> {
  return store.run({ ...store.getStore(), ...ctx }, fn);
}

export function onTrace(listener: (t: CallTrace) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function costUsd(model: string, u: TokenUsage): Reported {
  const p = pricingFor(model);
  if (!p || typeof u.outputTokens !== "number") return NOT_REPORTED;
  if (typeof u.cachedInputTokens === "number" && typeof u.uncachedInputTokens === "number" && p.cachedInputPerMTok !== undefined)
    return (u.uncachedInputTokens * p.inputPerMTok + u.cachedInputTokens * p.cachedInputPerMTok + u.outputTokens * p.outputPerMTok) / 1e6;
  if (typeof u.inputTokens !== "number") return NOT_REPORTED;
  return (u.inputTokens * p.inputPerMTok + u.outputTokens * p.outputPerMTok) / 1e6;
}

export function recordTrace(entry: Omit<CallTrace, "ts" | "runId" | "requirementCode" | "role" | "step" | "costUsd"> & { role?: string }) {
  const ctx = store.getStore() ?? {};
  const trace: CallTrace = {
    ts: new Date().toISOString(),
    runId: ctx.runId ?? null,
    requirementCode: ctx.requirementCode ?? null,
    step: ctx.step ?? null,
    ...entry,
    role: entry.role ?? ctx.role ?? "unknown",
    costUsd: costUsd(entry.model, entry),
  };
  for (const l of listeners) l(trace);
  const file = traceFile();
  if (file) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, JSON.stringify(trace) + "\n");
    } catch (err) {
      console.warn("[rtta] could not write trace:", (err as Error).message);
    }
  }
  return trace;
}

function traceFile(): string | null {
  if (process.env.RTTA_TRACE_FILE) return process.env.RTTA_TRACE_FILE;
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return null;
  return path.join(process.cwd(), "data", "traces", "calls.jsonl");
}
