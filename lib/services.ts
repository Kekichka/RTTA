import { getProvider } from "./ai";
import { AIError } from "./ai/errors";
import { withTraceContext } from "./ai/trace";
import type { AIProvider } from "./ai/types";
import type { Analysis, TestCase } from "./domain";
import * as repo from "./repo";
import { isAnalysisStale, requirementFingerprint } from "./staleness";

/** Retries once when the model output fails validation (malformed JSON / schema mismatch). */
async function withValidationRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AIError && err.code === "invalid_response") {
      console.warn("[rtta] invalid AI response, retrying once:", err.detail);
      return fn();
    }
    throw err;
  }
}

function logAndRethrow(err: unknown): never {
  if (err instanceof AIError) console.error(`[rtta] AI error (${err.code}):`, err.detail ?? err.message);
  throw err;
}

export async function analyzeRequirement(requirementId: string, provider: AIProvider = getProvider()): Promise<Analysis> {
  const req = repo.requireRequirement(requirementId);
  const result = await withTraceContext({ role: "analyst", requirementCode: req.code }, () =>
    withValidationRetry(() => provider.analyze(req)),
  ).catch(logAndRethrow);
  return repo.saveAnalysis({
    requirementId,
    provider: provider.name,
    model: provider.model,
    isDemo: provider.isDemo,
    requirementSnapshot: requirementFingerprint(req),
    result,
  });
}

export async function generateTestCases(
  requirementId: string,
  provider: AIProvider = getProvider(),
): Promise<{ created: TestCase[]; replaced: number; usedAnalysis: boolean }> {
  const req = repo.requireRequirement(requirementId);
  const latest = repo.getLatestAnalysis(requirementId);
  // An analysis made for an older version of the title/text is not passed to the model.
  const analysis = latest && !isAnalysisStale(latest, req) ? latest.result : null;
  const cases = await withTraceContext({ role: "generator", requirementCode: req.code }, () =>
    withValidationRetry(() => provider.generate(req, analysis)),
  ).catch(logAndRethrow);
  const stored = repo.replaceGeneratedTestCases(requirementId, cases, {
    source: provider.isDemo ? "demo" : "ai",
    provider: provider.name,
    model: provider.model,
  });
  return { ...stored, usedAnalysis: analysis !== null };
}
