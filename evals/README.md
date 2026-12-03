# evals/

Where the course's `evals/` layout maps in RTTA:

| Course expects | RTTA file | Command |
|---|---|---|
| `queries.jsonl` — reference set | [`queries.jsonl`](queries.jsonl), generated from [`../tests/eval/benchmark.ts`](../tests/eval/benchmark.ts) (B-01…B-05) and [`refusal-benchmark.ts`](refusal-benchmark.ts) (X-01…X-05, correct answer = flag/refuse) | `npm run evals:export` |
| `run.ts` — run the whole set | [`run.ts`](run.ts) → [`../tests/eval/quality.eval.ts`](../tests/eval/quality.eval.ts) (agent + verifier); [`../tests/eval/calibration.eval.ts`](../tests/eval/calibration.eval.ts) (verifier vs. human labels) | `npm run eval:demo` (offline) · `npm run eval:budget-stop` (offline) · `npm run eval:live` / `npm run calibrate` (real model, needs `.env`) |
| `report.md` — numbers | [`report.md`](report.md) = latest offline demo run (DEMO, not AI; reproduced by `npm run eval:demo`). Live-model reports: [`../docs/evaluation/`](../docs/evaluation/) (one per run, never edited by hand), summary in [`../docs/results.md`](../docs/results.md) | `npm run eval:demo` writes `report.md`; all runs write `test-results/` |
| traces | [`../docs/traces/`](../docs/traces/) (JSONL, one line per model call) | written by the runners |

Calibration files: `calibration-cases.jsonl` (30 generated cases), `calibration-labels.jsonl` (labels entered by
the author only), `calibration-sheet.md` (labelling sheet), `agreement.ts` (agreement and Cohen's κ).

## Data

Sample input files for the app: [`../data/sample/`](../data/sample/) (see [`../data/README.md`](../data/README.md)).

All inputs are synthetic: the requirements in the benchmark and refusal set were written for this project and
describe generic features (password reset, order cancellation, …). They contain no personal data, employer
material or third-party text, so they can be published. The calibration cases are model output from live run 2.
