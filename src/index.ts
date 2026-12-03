/**
 * Entry point of the end-to-end scenario (the same path the Workspace UI takes through app/api):
 *
 *   requirement text → analysis (src/ai) → agent generation (src/agent: loop ②, tools ①, verifier ⑤)
 *   → draft test cases stored in SQLite (src/repo.ts) → traceability coverage (src/coverage.ts)
 *
 * Run it offline with `npm run scenario` (demo provider, rule-based — not AI), or through the UI with `npm run dev`.
 * Models come from the environment (src/models.ts); pass `env` to pin them.
 */
import { getAgentModels, resolveAgentModels } from "./agent";
import type { Budget } from "./agent/loop";
import { budgetFromEnv } from "./agent/loop";
import { getProvider, resolveProvider } from "./ai";
import { computeCoverage } from "./coverage";
import * as repo from "./repo";
import { analyzeRequirement, generateTestCases, type GenerationOutcome } from "./services";

export { analyzeRequirement, generateTestCases } from "./services";

export interface ScenarioResult {
  requirementCode: string;
  analysisIssues: number;
  generation: GenerationOutcome;
  coveragePercent: number;
}

/** Creates a project + requirement, analyses it, runs the agent and returns the outcome. Uses the current DB. */
export async function runScenario(
  input: { project?: string; title: string; description: string },
  opts: { env?: Record<string, string | undefined>; budget?: Budget } = {},
): Promise<ScenarioResult> {
  const provider = opts.env ? resolveProvider(opts.env).provider : getProvider();
  const models = opts.env ? resolveAgentModels(opts.env) : getAgentModels();
  const project = repo.createProject({ name: input.project ?? "Scenario" });
  const req = repo.createRequirement(project.id, { title: input.title, description: input.description });

  const analysis = await analyzeRequirement(req.id, provider);
  const generation = await generateTestCases(req.id, models, opts.budget ?? budgetFromEnv(opts.env));
  const coverage = computeCoverage(repo.listRequirements(project.id), repo.listTestCases(project.id));

  return {
    requirementCode: req.code,
    analysisIssues: analysis.result.issues.length,
    generation,
    coveragePercent: coverage.totals.coveragePercent,
  };
}
