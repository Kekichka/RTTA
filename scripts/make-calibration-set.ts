/**
 * Builds evals/calibration-cases.jsonl: 30 REAL generated test cases (no labels) for calibrating the verifier
 * against human judgement. Source: the saved outputs of live run 2 (Groq openai/gpt-oss-120b, prompt v2,
 * 2026-12-02) in docs/evaluation/live-groq-run2-prompt-v2.outputs.json. Six cases per benchmark requirement,
 * picked at evenly spaced positions (deterministic, no cherry-picking).
 *
 * Run: node --experimental-strip-types scripts/make-calibration-set.ts
 * Also writes evals/calibration-labels.jsonl with EMPTY labels for the user to fill in (only if it does not exist).
 */
import fs from "node:fs";
import path from "node:path";
import { BENCHMARK } from "../tests/eval/benchmark.ts";

const root = process.cwd();
const source = "docs/evaluation/live-groq-run2-prompt-v2.outputs.json";
const data = JSON.parse(fs.readFileSync(path.join(root, source), "utf8")) as {
  model: string;
  outputs: { code: string; testCases: Record<string, unknown>[] }[];
};

const PER_REQUIREMENT = 6;
const lines: string[] = [];
for (const out of data.outputs) {
  const item = BENCHMARK.find((b) => b.code === out.code);
  if (!item) throw new Error(`Unknown benchmark item ${out.code}`);
  const n = out.testCases.length;
  const picks = Array.from({ length: PER_REQUIREMENT }, (_, i) => Math.floor((i * n) / PER_REQUIREMENT));
  for (const idx of picks) {
    const id = `CAL-${String(lines.length + 1).padStart(2, "0")}`;
    lines.push(
      JSON.stringify({
        id,
        source: { file: source, model: data.model, requirement: out.code, caseIndex: idx },
        requirement: { code: item.code, title: item.title, description: item.description },
        testCase: out.testCases[idx],
      }),
    );
  }
}
fs.mkdirSync(path.join(root, "evals"), { recursive: true });
fs.writeFileSync(path.join(root, "evals", "calibration-cases.jsonl"), lines.join("\n") + "\n");

const labels = path.join(root, "evals", "calibration-labels.jsonl");
if (!fs.existsSync(labels)) {
  const empty = lines.map((l) => JSON.stringify({ id: JSON.parse(l).id, verdict: null, inventedRule: null, notes: "" }));
  fs.writeFileSync(labels, empty.join("\n") + "\n");
}
// Human-readable sheet for labelling (same content as the JSONL).
const md = [
  "# Verifier calibration sheet (30 real cases, unlabeled)",
  "",
  `Source: \`${source}\` (${data.model}). Label each case in \`evals/calibration-labels.jsonl\`:`,
  '- `verdict`: `"pass"` if you would let the case through the gate, `"fail"` otherwise;',
  "- `inventedRule`: `true` if the case relies on a rule/value/message the requirement does not state and does NOT declare it",
  "  as an assumption (basedOnAssumption=true with the assumption written in the description or preconditions), else `false`.",
  "",
];
for (const l of lines) {
  const c = JSON.parse(l);
  const t = c.testCase;
  md.push(
    `## ${c.id} — ${c.requirement.code}: ${t.title}`,
    "",
    `**Requirement:** ${c.requirement.description}`,
    "",
    `- Type / priority: ${t.type} / ${t.priority} · basedOnAssumption: **${t.basedOnAssumption}**`,
    `- Description: ${t.description || "—"}`,
    `- Preconditions: ${(t.preconditions as string[]).join("; ") || "—"}`,
    `- Steps: ${(t.steps as string[]).map((s: string, i: number) => `${i + 1}. ${s}`).join(" ")}`,
    `- Expected result: ${t.expectedResult}`,
    `- Test data: ${t.testData || "—"}`,
    "",
  );
}
fs.writeFileSync(path.join(root, "evals", "calibration-sheet.md"), md.join("\n"));
console.log(`Wrote ${lines.length} calibration cases.`);
