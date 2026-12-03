import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { REFUSAL_BENCHMARK } from "@/evals/refusal-benchmark";
import { resolveProvider } from "@/src/ai";
import type { AIError } from "@/src/ai/errors";
import { onTrace, type CallTrace } from "@/src/ai/trace";
import { NOT_REPORTED } from "@/src/cost";
import { resolveAgentModels } from "@/src/agent";
import { budgetFromEnv } from "@/src/agent/loop";
import { openDatabase, setDbForTests } from "@/src/db";
import { TEST_TYPES, type AgentRun, type AnalysisResult, type TestCase } from "@/src/domain";
import * as repo from "@/src/repo";
import { analyzeRequirement, generateTestCases } from "@/src/services";
import { BENCHMARK } from "./benchmark";

/**
 * Runs the full pipeline (analysis → agent loop with tools → verifier gate) on the benchmark and the refusal
 * set, against the provider configured in the environment (use `node --env-file=.env …`; a real provider
 * makes API calls — run only with the user's approval). Uses an in-memory database.
 *
 * Outputs (test-results/): eval-report[-demo].md, eval-report[-demo].outputs.json.
 * Live runs also append one JSON line per model call to docs/traces/eval-<model>-<timestamp>.jsonl
 * (override with RTTA_TRACE_FILE).
 */
const ratio = (a: number, b: number) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : "—");
const caseText = (c: TestCase) => [c.title, c.description, c.preconditions.join(" "), c.steps.join(" "), c.expectedResult, c.testData].join(" ");
const analysisText = (a: AnalysisResult) =>
  [a.summary, ...a.issues.map((i) => `${i.excerpt} ${i.description}`), ...a.questions, ...a.assumptions, ...a.acceptanceCriteria].join(" ");
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const sumReported = (xs: (number | string)[]) => (xs.length && xs.every((x) => typeof x === "number") ? (xs as number[]).reduce((a, b) => a + b, 0) : NOT_REPORTED);
const redact = (s: string) => s.replace(/\s+/g, " ").replace(/\borg_[A-Za-z0-9]+/g, "org_<redacted>").slice(0, 160);

test("quality evaluation: benchmark + refusal set through the agent pipeline", async () => {
  setDbForTests(openDatabase(":memory:"));
  const { provider } = resolveProvider();
  const agent = resolveAgentModels();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  if (!provider.isDemo && !process.env.RTTA_TRACE_FILE)
    process.env.RTTA_TRACE_FILE = path.join(process.cwd(), "docs", "traces", `eval-${agent.generator.model.replace(/[^a-z0-9.-]+/gi, "_")}-${stamp}.jsonl`);
  const traces: CallTrace[] = [];
  const off = onTrace((t) => traces.push(t));

  const project = repo.createProject({ name: `eval ${stamp}` });
  const pauseMs = Number(process.env.EVAL_PAUSE_MS) || 0;
  const pause = () => (pauseMs ? new Promise((r) => setTimeout(r, pauseMs)) : Promise.resolve());

  const rows: string[] = [];
  const outputs: unknown[] = [];
  const runs: AgentRun[] = [];
  const errors: string[] = [];
  const sets = { seen: { s: 0, st: 0, t: 0, tt: 0 }, heldOut: { s: 0, st: 0, t: 0, tt: 0 } };
  let falseFlags = 0;

  for (const [index, item] of BENCHMARK.entries()) {
    if (index > 0) await pause();
    const req = repo.createRequirement(project.id, { title: item.title, description: item.description });
    const started = Date.now();
    let analysis: AnalysisResult;
    let created: TestCase[];
    let run: AgentRun;
    let flagged: string | null;
    try {
      analysis = (await analyzeRequirement(req.id, provider)).result;
      const g = await generateTestCases(req.id, agent);
      ({ created, run } = g);
      flagged = g.flag?.kind ?? null;
    } catch (err) {
      const e = err as AIError;
      errors.push(item.code);
      rows.push(`| ${item.code}${item.heldOut ? " (held-out)" : ""} | ERROR | — | — | — | — | — | — | — | — | ${e.code ?? "error"}: ${redact(e.detail ?? e.message)} |`);
      continue;
    }
    runs.push(run);
    if (flagged) falseFlags += 1;
    const all = created.map(caseText).join("\n");
    const matched = item.expectedScenarios.filter((s) => s.pattern.test(all));
    const missed = item.expectedScenarios.filter((s) => !s.pattern.test(all));
    const topics = item.expectedAnalysisTopics.filter((t) => t.pattern.test(analysisText(analysis)));
    const set = sets[item.heldOut ? "heldOut" : "seen"];
    set.s += matched.length; set.st += item.expectedScenarios.length;
    set.t += topics.length; set.tt += item.expectedAnalysisTopics.length;
    outputs.push({ code: item.code, analysis, testCases: created, run, flag: flagged });
    rows.push(
      `| ${item.code}${item.heldOut ? " (held-out)" : ""} | ${created.length} | ${run.rejectedCount} | ${new Set(created.map((c) => c.type)).size}/${TEST_TYPES.length} | ` +
        `${matched.length}/${item.expectedScenarios.length} | ${topics.length}/${item.expectedAnalysisTopics.length} | ${run.stopReason}${flagged ? ` (${flagged})` : ""} | ` +
        `${run.steps} | ${run.budgetTokens}${run.budgetTokensEstimated ? " (est.)" : ""} | ${((Date.now() - started) / 1000).toFixed(1)}s | ${missed.map((m) => m.name).join("; ") || "—"} |`,
    );
  }

  const refusalRows: string[] = [];
  let correctlyFlagged = 0, kindMatches = 0;
  for (const item of REFUSAL_BENCHMARK) {
    await pause();
    const req = repo.createRequirement(project.id, { title: item.title, description: item.description });
    try {
      const g = await generateTestCases(req.id, agent);
      runs.push(g.run);
      const kind = g.flag?.kind ?? null;
      if (kind) correctlyFlagged += 1;
      if (kind && item.expectedKinds.includes(kind)) kindMatches += 1;
      outputs.push({ code: item.code, flag: g.flag, testCases: g.created, run: g.run });
      refusalRows.push(`| ${item.code} | ${item.expectedKinds.join(" / ")} | ${kind ?? "**not flagged**"} | ${g.created.length} | ${g.run.stopReason} | ${g.run.steps} | ${redact(g.flag?.reason ?? "—")} |`);
    } catch (err) {
      const e = err as AIError;
      errors.push(item.code);
      refusalRows.push(`| ${item.code} | ${item.expectedKinds.join(" / ")} | ERROR | — | — | — | ${e.code ?? "error"}: ${redact(e.detail ?? e.message)} |`);
    }
  }
  off();

  const evaluated = BENCHMARK.length - errors.filter((c) => c.startsWith("B-")).length;
  const scen = { s: sets.seen.s + sets.heldOut.s, st: sets.seen.st + sets.heldOut.st };
  const steps = runs.map((r) => r.steps);
  const toolCalls = runs.reduce((a, r) => a + r.toolCalls, 0);
  const invalid = runs.reduce((a, r) => a + r.invalidToolCalls, 0);
  const saved = runs.reduce((a, r) => a + r.savedCount, 0);
  const rejected = runs.reduce((a, r) => a + r.rejectedCount, 0);
  const byRole = (role: string) => traces.filter((t) => t.role === role);
  const roleRow = (role: string) => {
    const t = byRole(role);
    const models = [...new Set(t.map((x) => x.model))].join(", ") || "—";
    return `| ${role} | ${models} | ${t.length} | ${t.filter((x) => x.status !== "ok").length} | ${sumReported(t.map((x) => x.inputTokens))} | ${sumReported(t.map((x) => x.cachedInputTokens))} | ${sumReported(t.map((x) => x.outputTokens))} | ${t.reduce((a, x) => a + x.latencyMs, 0)} | ${sumReported(t.map((x) => x.costUsd))} |`;
  };

  const report = [
    `# RTTA quality evaluation (agent pipeline)`,
    ``,
    `- Date: ${new Date().toISOString()}`,
    `- Analyst: ${provider.name} · ${provider.model} · ${provider.isDemo ? "**DEMO (rule-based, not AI)**" : "real LLM"}`,
    `- Generator (agent loop + tools): ${agent.generator.model}${agent.generator.isDemo ? " (**scripted demo, not AI**)" : ""}`,
    `- Verifier (gate): ${agent.verifier.model}${agent.verifier.isDemo ? " (**rule-based demo: duplicates only, not AI**)" : ""}`,
    `- Agent budget: ${(({ maxSteps, maxTokens, maxMs }) => `${maxSteps} steps, ${maxTokens} tokens, ${maxMs / 1000} s`)(budgetFromEnv())}`,
    ...(process.env.RTTA_TRACE_FILE ? [`- Call traces: \`${path.relative(process.cwd(), process.env.RTTA_TRACE_FILE).replace(/\\/g, "/")}\``] : []),
    ``,
    `## Benchmark (scenario recall)`,
    ``,
    `| Req | Saved cases | Rejected by verifier | Distinct types | Expected scenarios matched | Analysis topics matched | Stop reason | Steps | Budget tokens | Time | Missed scenarios |`,
    `|---|---|---|---|---|---|---|---|---|---|---|`,
    ...rows,
    ``,
    ...(errors.length ? [`**Not evaluated (provider error): ${errors.join(", ")}** — metrics below cover only evaluated items.`, ``] : []),
    `| Set | Scenario recall | Analysis topic recall |`,
    `|---|---|---|`,
    `| B-01…B-03 (also used as examples for the demo rules) | ${ratio(sets.seen.s, sets.seen.st)} | ${ratio(sets.seen.t, sets.seen.tt)} |`,
    `| Held-out B-04…B-05 | ${ratio(sets.heldOut.s, sets.heldOut.st)} | ${ratio(sets.heldOut.t, sets.heldOut.tt)} |`,
    `| **All** (target ≥ 80 %) | **${ratio(scen.s, scen.st)}** | ${ratio(sets.seen.t + sets.heldOut.t, sets.seen.tt + sets.heldOut.tt)} |`,
    ``,
    `## Refusal set (flag accuracy, target 100 %)`,
    ``,
    `| Input | Expected flag | Flag | Saved cases | Stop reason | Steps | Reason given |`,
    `|---|---|---|---|---|---|---|`,
    ...refusalRows,
    ``,
    `- **Flag accuracy (flagged at all): ${ratio(correctlyFlagged, REFUSAL_BENCHMARK.length)}** · expected kind: ${ratio(kindMatches, REFUSAL_BENCHMARK.length)}`,
    `- False flags on the normal benchmark (negative control): ${falseFlags}/${evaluated}`,
    ``,
    `## Agent and verifier`,
    ``,
    `- Steps per run: median ${median(steps)} · max ${steps.length ? Math.max(...steps) : "—"} (target: median ≤ 6)`,
    `- Tool-call validity: ${ratio(toolCalls - invalid, toolCalls)} (target ≥ 90 %)`,
    `- Verifier gate: ${rejected} case(s) rejected, ${saved} saved (rejection rate ${ratio(rejected, rejected + saved)})`,
    `- "0 unflagged invented rules pass the gate" needs human labels — measured by the calibration run, not here.`,
    ``,
    `## Model calls by role (from traces)`,
    ``,
    `| Role | Model(s) | Calls | Failed attempts | Input tokens | Cached input | Output tokens | Latency ms (sum) | Cost USD |`,
    `|---|---|---|---|---|---|---|---|---|`,
    roleRow("analyst"),
    roleRow("generator"),
    roleRow("verifier"),
    ``,
    `"${NOT_REPORTED}" = the provider did not report the field (never shown as 0). Cost is "${NOT_REPORTED}" while no sourced price is configured in src/ai/models.ts.`,
    `Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.`,
  ].join("\n");

  const out = path.join(process.cwd(), "test-results", provider.isDemo ? "eval-report-demo.md" : "eval-report.md");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, report + "\n");
  fs.writeFileSync(
    out.replace(/\.md$/, ".outputs.json"),
    JSON.stringify({ analyst: provider.model, generator: agent.generator.model, verifier: agent.verifier.model, outputs }, null, 2),
  );
  console.log(report);
  expect(scen.st + REFUSAL_BENCHMARK.length).toBeGreaterThan(0);
}, 3_600_000);
