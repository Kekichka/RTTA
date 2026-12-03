import { randomUUID } from "node:crypto";
import { getProvider } from "./ai";
import { AIError } from "./ai/errors";
import { GENERATION_AGENT_SYSTEM, generationAgentTask } from "./ai/prompts";
import { withTraceContext } from "./ai/trace";
import type { AIProvider } from "./ai/types";
import { getAgentModels, type AgentModels } from "./agent";
import { budgetFromEnv, runAgent, type Budget } from "./agent/loop";
import { TOOLS, executeTool, newRunState, toolSpecs, type ToolContext } from "./agent/tools";
import type { AgentRun, Analysis, RequirementFlag, TestCase } from "./domain";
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

export interface GenerationOutcome {
  created: TestCase[];
  replaced: number;
  usedAnalysis: boolean;
  run: AgentRun;
  flag: RequirementFlag | null;
}

/**
 * Generates test cases through the agent pipeline: the agent loop (②) drives the generator model, which acts
 * only through tools (①); save_test_cases passes every case through the verifier gate (⑤) before storing it.
 */
export async function generateTestCases(
  requirementId: string,
  models: AgentModels = getAgentModels(),
  budget: Budget = budgetFromEnv(),
): Promise<GenerationOutcome> {
  const req = repo.requireRequirement(requirementId);
  const latest = repo.getLatestAnalysis(requirementId);
  // An analysis made for an older version of the title/text is not passed to the model.
  const analysis = latest && !isAnalysisStale(latest, req) ? latest.result : null;
  const { generator, verifier } = models;
  repo.setRequirementFlag(requirementId, null);

  const ctx: ToolContext = {
    requirementId,
    analysis,
    generator: { provider: generator.provider, model: generator.model, isDemo: generator.isDemo },
    verifier,
    state: newRunState(),
  };
  const runId = randomUUID();
  const result = await withTraceContext({ runId, requirementCode: req.code, role: "generator" }, () =>
    runAgent({
      model: generator,
      system: GENERATION_AGENT_SYSTEM,
      task: generationAgentTask(req.code),
      tools: toolSpecs(TOOLS),
      execute: (call) => executeTool(call, ctx, TOOLS),
      budget,
    }),
  );

  const run = repo.saveAgentRun({
    requirementId,
    provider: generator.provider,
    model: generator.model,
    verifierModel: verifier.model,
    isDemo: generator.isDemo,
    stopReason: result.stopReason,
    steps: result.steps,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
    budgetTokens: result.budgetTokens,
    budgetTokensEstimated: result.budgetTokensEstimated,
    toolCalls: result.toolCalls,
    invalidToolCalls: result.invalidToolCalls,
    savedCount: ctx.state.savedIds.length,
    rejectedCount: ctx.state.rejected,
    durationMs: result.durationMs,
    ...(result.error ? { error: result.error.code } : {}),
  });
  console.info(`[rtta] agent run ${run.id} ${req.code}: ${run.stopReason}, ${run.steps} steps, saved ${run.savedCount}, rejected ${run.rejectedCount}`);

  // A provider failure before anything was saved is reported as an error (HTTP status from the AIError).
  if (result.error && ctx.state.savedIds.length === 0 && !ctx.state.flagged) logAndRethrow(result.error);

  return {
    created: ctx.state.savedIds.map(repo.requireTestCase),
    replaced: ctx.state.replaced,
    usedAnalysis: analysis !== null,
    run,
    flag: repo.requireRequirement(requirementId).flag,
  };
}
