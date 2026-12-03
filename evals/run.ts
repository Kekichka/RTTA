// Runs the whole reference set (evals/queries.jsonl = tests/eval/benchmark.ts + evals/refusal-benchmark.ts)
// through the agent pipeline. Reports go to test-results/; the offline demo report is also copied to evals/report.md.
//   npm run eval:demo         offline, demo provider (rule-based, not AI) → evals/report.md
//   npm run eval:budget-stop  offline, AGENT_MAX_STEPS=2 — every run stops on the step budget
//   npm run eval:live         real model from .env (needs the author's approval; uses the API key)
// Cross-platform: Windows shells cannot use `VAR=value npm run …`.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const mode = process.argv[2] ?? "demo";
const env: NodeJS.ProcessEnv = { ...process.env };
const args = ["node_modules/vitest/vitest.mjs", "run", "--config", "vitest.eval.config.ts", "tests/eval/quality.eval.ts"];
if (mode === "demo") env.AI_PROVIDER = "demo";
else if (mode === "budget-stop") Object.assign(env, { AI_PROVIDER: "demo", AGENT_MAX_STEPS: "2" });
else if (mode === "live") {
  if (!fs.existsSync(".env")) throw new Error("live mode needs a .env file (see .env.example)");
  args.unshift("--env-file=.env");
  env.EVAL_PAUSE_MS ??= "30000";
} else throw new Error(`unknown mode "${mode}" (demo | budget-stop | live)`);

const r = spawnSync(process.execPath, args, { stdio: "inherit", env });
if (r.status === 0 && mode === "demo") {
  fs.copyFileSync("test-results/eval-report-demo.md", "evals/report.md");
  console.log("Report copied to evals/report.md");
}
process.exit(r.status ?? 1);
