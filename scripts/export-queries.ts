// Regenerates evals/queries.jsonl from tests/eval/benchmark.ts and evals/refusal-benchmark.ts.
//   npm run evals:export
import fs from "node:fs";
import { buildQueries, toJsonl } from "../evals/queries.ts";

const lines = buildQueries();
fs.writeFileSync("evals/queries.jsonl", toJsonl(lines));
console.log(`Wrote ${lines.length} queries to evals/queries.jsonl`);
