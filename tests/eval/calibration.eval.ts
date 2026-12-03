import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { z } from "zod";
import { agreement } from "@/evals/agreement";
import { onTrace, redactErrorDetail, type CallTrace } from "@/src/ai/trace";
import { resolveAgentModels } from "@/src/agent";
import { GeneratedTestCaseSchema, type Verification } from "@/src/domain";

/**
 * Verifier calibration (component ⑤): runs the configured verifier on the 30 real cases of
 * evals/calibration-cases.jsonl and compares its verdicts with the USER's labels in evals/calibration-labels.jsonl.
 * Refuses to run while any label is missing. A real verifier model makes API calls — run only with approval:
 *   node --env-file=.env node_modules/vitest/vitest.mjs run --config vitest.eval.config.ts tests/eval/calibration.eval.ts
 * Writes test-results/calibration-report.md and traces to docs/traces/calibration-<model>-<timestamp>.jsonl.
 */
const dir = path.join(process.cwd(), "evals");
const readJsonl = (f: string) =>
  fs.readFileSync(path.join(dir, f), "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown);

const CaseSchema = z.object({
  id: z.string(),
  requirement: z.object({ code: z.string(), title: z.string(), description: z.string() }),
  testCase: GeneratedTestCaseSchema,
});
const LabelSchema = z.object({ id: z.string(), verdict: z.enum(["pass", "fail"]), inventedRule: z.boolean(), notes: z.string().optional() });

test("verifier calibration against human labels", async () => {
  const cases = readJsonl("calibration-cases.jsonl").map((c) => CaseSchema.parse(c));
  const rawLabels = readJsonl("calibration-labels.jsonl");
  const missing = rawLabels.filter((l) => !LabelSchema.safeParse(l).success).map((l) => (l as { id?: string }).id ?? "?");
  if (missing.length || rawLabels.length !== cases.length)
    throw new Error(`Calibration labels are incomplete (${missing.length} missing/invalid: ${missing.slice(0, 10).join(", ")}). Labels are entered by the user only.`);
  const labels = new Map(rawLabels.map((l) => LabelSchema.parse(l)).map((l) => [l.id, l]));

  const { verifier } = resolveAgentModels();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  if (!verifier.isDemo && !process.env.RTTA_TRACE_FILE)
    process.env.RTTA_TRACE_FILE = path.join(process.cwd(), "docs", "traces", `calibration-${verifier.model.replace(/[^a-z0-9.-]+/gi, "_")}-${stamp}.jsonl`);
  const traces: CallTrace[] = [];
  const off = onTrace((t) => traces.push(t));
  const pauseMs = Number(process.env.EVAL_PAUSE_MS) || 0;

  // Each case is verified on its own (one case per call), so verdicts are independent of batch composition.
  const results: { id: string; human: (typeof labels extends Map<string, infer L> ? L : never); verdict: Verification | null; error?: string }[] = [];
  for (const [i, c] of cases.entries()) {
    if (i > 0 && pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    try {
      const [verdict] = await verifier.verify({ requirement: c.requirement, cases: [c.testCase] });
      results.push({ id: c.id, human: labels.get(c.id)!, verdict });
    } catch (err) {
      results.push({ id: c.id, human: labels.get(c.id)!, verdict: null, error: `${(err as { code?: string }).code ?? "error"}${(err as { detail?: string }).detail ? ` — ${redactErrorDetail((err as { detail?: string }).detail)?.slice(0, 160)}` : ""}` });
    }
  }
  off();

  const ok = results.filter((r) => r.verdict);
  const a = agreement(ok.map((r) => r.human.verdict), ok.map((r) => r.verdict!.verdict));
  const invented = ok.filter((r) => r.human.inventedRule);
  const inventedPassed = invented.filter((r) => r.verdict!.verdict === "pass");
  const pct = (x: number) => `${(x * 100).toFixed(1)} %`;

  const report = [
    `# Verifier calibration`,
    ``,
    `- Date: ${new Date().toISOString()}`,
    `- Verifier: ${verifier.model}${verifier.isDemo ? " (**rule-based demo, not AI**)" : ""}`,
    `- Cases: ${cases.length} real generated cases (evals/calibration-cases.jsonl); human labels by the user (evals/calibration-labels.jsonl)`,
    ...(process.env.RTTA_TRACE_FILE ? [`- Call traces: \`${path.relative(process.cwd(), process.env.RTTA_TRACE_FILE).replace(/\\/g, "/")}\``] : []),
    ...(results.length > ok.length ? [`- **Verifier errors on ${results.length - ok.length} case(s): ${results.filter((r) => !r.verdict).map((r) => `${r.id} (${r.error})`).join(", ")}** — excluded below.`] : []),
    ``,
    `| | Verifier pass | Verifier fail |`,
    `|---|---|---|`,
    `| **Human pass** | ${a.confusion.humanPass_verifierPass} | ${a.confusion.humanPass_verifierFail} |`,
    `| **Human fail** | ${a.confusion.humanFail_verifierPass} | ${a.confusion.humanFail_verifierFail} |`,
    ``,
    `- Observed agreement: **${pct(a.observedAgreement)}** (n = ${a.n})`,
    `- Cohen's κ: **${a.kappa === null ? "undefined (no variation)" : a.kappa.toFixed(3)}**`,
    `- Cases the human marked as containing an invented rule: ${invented.length}; passed by the verifier: **${inventedPassed.length}** (target 0)` +
      (inventedPassed.length ? ` — ${inventedPassed.map((r) => r.id).join(", ")}` : ""),
    ``,
    `| Case | Human | Invented rule (human) | Verifier | Verifier issues |`,
    `|---|---|---|---|---|`,
    ...results.map((r) => `| ${r.id} | ${r.human.verdict} | ${r.human.inventedRule ? "yes" : "no"} | ${r.verdict?.verdict ?? `ERROR ${r.error}`} | ${(r.verdict?.issues ?? []).map((i) => `${i.type}: ${i.detail}`.replace(/\|/g, "/").slice(0, 140)).join("; ") || "—"} |`),
    ``,
    `Verifier calls: ${traces.length} · failed attempts: ${traces.filter((t) => t.status !== "ok").length}`,
  ].join("\n");
  const out = path.join(process.cwd(), "test-results", "calibration-report.md");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, report + "\n");
  console.log(report);
  expect(ok.length).toBeGreaterThan(0);
}, 3_600_000);
