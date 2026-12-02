import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { resolveProvider } from "@/lib/ai";
import { TEST_TYPES, type AnalysisResult, type GeneratedTestCase } from "@/lib/domain";
import { BENCHMARK } from "./benchmark";

/**
 * Runs the benchmark against the provider configured in the environment (.env.local is NOT loaded
 * automatically — export the variables or use `node --env-file=.env.local`).
 * Writes test-results/eval-report.md. Calls a paid API when a real provider is configured.
 */
const caseText = (c: GeneratedTestCase) =>
  [c.title, c.description, c.preconditions.join(" "), c.steps.join(" "), c.expectedResult, c.testData].join(" ");
const analysisText = (a: AnalysisResult) =>
  [a.summary, ...a.issues.map((i) => `${i.excerpt} ${i.description}`), ...a.questions, ...a.assumptions, ...a.acceptanceCriteria].join(" ");

test("quality evaluation against the manual benchmark", async () => {
  const { provider } = resolveProvider();
  const rows: string[] = [];
  let scenarioHits = 0, scenarioTotal = 0, topicHits = 0, topicTotal = 0;

  for (const item of BENCHMARK) {
    const req = { code: item.code, title: item.title, description: item.description };
    const started = Date.now();
    const analysis = await provider.analyze(req);
    const cases = await provider.generate(req, analysis);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    const all = cases.map(caseText).join("\n");
    const matched = item.expectedScenarios.filter((s) => s.pattern.test(all));
    const missed = item.expectedScenarios.filter((s) => !s.pattern.test(all));
    const aText = analysisText(analysis);
    const topics = item.expectedAnalysisTopics.filter((t) => t.pattern.test(aText));
    const types = new Set(cases.map((c) => c.type));
    const assumptionCases = cases.filter((c) => c.basedOnAssumption).length;

    scenarioHits += matched.length; scenarioTotal += item.expectedScenarios.length;
    topicHits += topics.length; topicTotal += item.expectedAnalysisTopics.length;
    rows.push(
      `| ${item.code} | ${cases.length} | ${types.size}/${TEST_TYPES.length} | ${matched.length}/${item.expectedScenarios.length} | ` +
        `${topics.length}/${item.expectedAnalysisTopics.length} | ${analysis.issues.length} | ${assumptionCases} | ${seconds}s | ` +
        `${missed.map((m) => m.name).join("; ") || "—"} |`,
    );
  }

  const report = [
    `# RTTA quality evaluation`,
    ``,
    `- Date: ${new Date().toISOString()}`,
    `- Provider: ${provider.name} · model: ${provider.model} · ${provider.isDemo ? "**DEMO (rule-based, not AI)**" : "real LLM"}`,
    ``,
    `| Req | Cases | Distinct types | Expected scenarios matched | Analysis topics matched | Issues | Assumption-based cases | Time | Missed scenarios |`,
    `|---|---|---|---|---|---|---|---|---|`,
    ...rows,
    ``,
    `**Scenario recall:** ${scenarioHits}/${scenarioTotal} (${Math.round((scenarioHits / scenarioTotal) * 100)}%) · ` +
      `**Analysis topic recall:** ${topicHits}/${topicTotal} (${Math.round((topicHits / topicTotal) * 100)}%)`,
    ``,
    `Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.`,
  ].join("\n");

  const out = path.join(process.cwd(), "test-results", provider.isDemo ? "eval-report-demo.md" : "eval-report.md");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, report + "\n");
  console.log(report);
  expect(scenarioTotal).toBeGreaterThan(0);
}, 600_000);
