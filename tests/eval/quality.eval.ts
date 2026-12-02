import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { resolveProvider } from "@/lib/ai";
import type { AIError } from "@/lib/ai/errors";
import { TEST_TYPES, type AnalysisResult, type GeneratedTestCase } from "@/lib/domain";
import { BENCHMARK } from "./benchmark";

/**
 * Runs the benchmark against the provider configured in the environment (.env.local is NOT loaded
 * automatically — export the variables or use `node --env-file=.env.local`).
 * Writes test-results/eval-report.md. Calls a paid API when a real provider is configured.
 */
const ratio = (a: number, b: number) => (b ? `${a}/${b} (${Math.round((a / b) * 100)}%)` : "—");
const caseText = (c: GeneratedTestCase) =>
  [c.title, c.description, c.preconditions.join(" "), c.steps.join(" "), c.expectedResult, c.testData].join(" ");
const analysisText = (a: AnalysisResult) =>
  [a.summary, ...a.issues.map((i) => `${i.excerpt} ${i.description}`), ...a.questions, ...a.assumptions, ...a.acceptanceCriteria].join(" ");

test("quality evaluation against the manual benchmark", async () => {
  const { provider } = resolveProvider();
  const rows: string[] = [];
  const errors: string[] = [];
  const outputs: unknown[] = [];
  let scenarioHits = 0, scenarioTotal = 0, topicHits = 0, topicTotal = 0;
  const sets = { seen: { s: 0, st: 0, t: 0, tt: 0 }, heldOut: { s: 0, st: 0, t: 0, tt: 0 } };

  // Optional pause between requirements for providers with per-minute token limits.
  const pauseMs = Number(process.env.EVAL_PAUSE_MS) || 0;
  for (const [index, item] of BENCHMARK.entries()) {
    if (index > 0 && pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    const req = { code: item.code, title: item.title, description: item.description };
    const started = Date.now();
    let analysis: AnalysisResult, cases: GeneratedTestCase[];
    try {
      analysis = await provider.analyze(req);
      cases = await provider.generate(req, analysis);
    } catch (err) {
      const e = err as AIError;
      const detail = (e.detail ?? e.message).replace(/\s+/g, " ").replace(/\borg_[A-Za-z0-9]+/g, "org_<redacted>").slice(0, 160);
      errors.push(item.code);
      rows.push(`| ${item.code}${item.heldOut ? " (held-out)" : ""} | ERROR | — | — | — | — | — | — | — | ${e.code ?? "error"}: ${detail} |`);
      continue;
    }
    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    const all = cases.map(caseText).join("\n");
    const matched = item.expectedScenarios.filter((s) => s.pattern.test(all));
    const missed = item.expectedScenarios.filter((s) => !s.pattern.test(all));
    const aText = analysisText(analysis);
    const topics = item.expectedAnalysisTopics.filter((t) => t.pattern.test(aText));
    const types = new Set(cases.map((c) => c.type));
    const assumptionCases = cases.filter((c) => c.basedOnAssumption).length;
    const tbd = (analysis.improvedRequirement.match(/\[TBD/g) ?? []).length;
    outputs.push({ code: item.code, analysis, testCases: cases });

    const set = sets[item.heldOut ? "heldOut" : "seen"];
    set.s += matched.length; set.st += item.expectedScenarios.length;
    set.t += topics.length; set.tt += item.expectedAnalysisTopics.length;
    scenarioHits += matched.length; scenarioTotal += item.expectedScenarios.length;
    topicHits += topics.length; topicTotal += item.expectedAnalysisTopics.length;
    rows.push(
      `| ${item.code}${item.heldOut ? " (held-out)" : ""} | ${cases.length} | ${types.size}/${TEST_TYPES.length} | ${matched.length}/${item.expectedScenarios.length} | ` +
        `${topics.length}/${item.expectedAnalysisTopics.length} | ${analysis.issues.length} | ${tbd} | ${assumptionCases}/${cases.length} | ${seconds}s | ` +
        `${missed.map((m) => m.name).join("; ") || "—"} |`,
    );
  }

  const report = [
    `# RTTA quality evaluation`,
    ``,
    `- Date: ${new Date().toISOString()}`,
    `- Provider: ${provider.name} · model: ${provider.model} · ${provider.isDemo ? "**DEMO (rule-based, not AI)**" : "real LLM"}`,
    ``,
    `| Req | Cases | Distinct types | Expected scenarios matched | Analysis topics matched | Issues | [TBD] in improved wording | Assumption-based cases | Time | Missed scenarios |`,
    `|---|---|---|---|---|---|---|---|---|---|`,
    ...rows,
    ``,
    ...(errors.length ? [`**Not evaluated (provider error): ${errors.join(", ")}** — recall below covers only the evaluated requirements.`, ``] : []),
    `**Scenario recall:** ${ratio(scenarioHits, scenarioTotal)} · **Analysis topic recall:** ${ratio(topicHits, topicTotal)}`,
    ``,
    `| Set | Scenario recall | Analysis topic recall |`,
    `|---|---|---|`,
    ...(["seen", "heldOut"] as const).map((k) => {
      const x = sets[k];
      return `| ${k === "seen" ? "B-01…B-03 (also used as examples for the demo rules)" : "Held-out B-04…B-05"} | ${ratio(x.s, x.st)} | ${ratio(x.t, x.tt)} |`;
    }),
    ``,
    `Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.`,
  ].join("\n");

  const out = path.join(process.cwd(), "test-results", provider.isDemo ? "eval-report-demo.md" : "eval-report.md");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, report + "\n");
  fs.writeFileSync(out.replace(/\.md$/, ".outputs.json"), JSON.stringify({ provider: provider.name, model: provider.model, outputs }, null, 2));
  console.log(report);
  expect(scenarioTotal).toBeGreaterThan(0);
}, 1_800_000);
