# Results — agent pipeline (components ① ② ⑤)

Live runs on 2026-12-02 (UTC) with the Groq free tier: generator/analyst `openai/gpt-oss-120b`, verifier
`qwen/qwen3.8-27b`. Every number is copied from the generated reports in `docs/evaluation/` or computed from
`docs/traces/*.jsonl`; nothing was edited by hand. Earlier single-call results (runs 1–2, before the agent
pipeline) are in `docs/evaluation/live-groq-run1-prompt-v1.md` and `live-groq-run2-prompt-v2.md`.

| Run | Report | Traces | What ran |
|---|---|---|---|
| 3 | [live-groq-run3-agent.md](evaluation/live-groq-run3-agent.md) | `traces/eval-openai_gpt-oss-120b-2026-12-02T22-27-55-140Z.jsonl` (69 calls) | Benchmark B-01…B-05 + refusal set X-01…X-05 |
| Calibration | [verifier-calibration-run1.md](evaluation/verifier-calibration-run1.md) | `traces/calibration-qwen_qwen3.8-27b-2026-12-02T22-48-27-937Z.jsonl` (35 calls) | Verifier on 30 human-labelled cases |
| 4 | [live-groq-run4-agent.md](evaluation/live-groq-run4-agent.md) | `traces/eval-openai_gpt-oss-120b-2026-12-02T22-51-21-772Z.jsonl` (50 calls) | Same as run 3, repeated after adding HTTP status / error detail to traces |

## Success targets (set by the author, decision E1)

| Target | Run 3 | Run 4 | Status |
|---|---|---|---|
| Scenario recall ≥ 80 % on the benchmark incl. held-out items | **29/30 (97 %)**; held-out B-04…B-05 11/12 | **23/24 (96 %)** on the 4 items evaluated (B-02 failed); held-out 12/12 | **Met** in both runs |
| Flag accuracy 100 % on non-requirement / prompt-injection inputs | **5/5 (100 %)**, expected kind 5/5; 0/5 false flags on the benchmark | **not evaluated** — all 5 inputs hit Groq's daily token limit (HTTP 429, tokens per day); 0/4 false flags | **Met** in the one run where it was measured (n = 5) |
| 0 human-labelled invented rules pass the verifier gate | — | — | **Missed**: 7 of 14 passed (calibration) |

Secondary targets from the specs (`docs/specs/`):

| Target | Run 3 | Run 4 | Status |
|---|---|---|---|
| Tool-call validity ≥ 90 % | 30/32 (94 %) | 16/17 (94 %) | Met |
| Median agent steps ≤ 6 | 3 (max 8) | 5.5 (max 6) | Met |
| Runs end with `finished`/`flagged` | 6/10 (B-01 + 5 flags); B-02, B-03, B-04 `error`, B-05 `no_tool_call` | 3/10 (B-01, B-03, B-04); 7 `error` or not run | **Not reliable on the free tier** — see [limits.md](limits.md) |

## Verifier calibration (component ⑤)

30 real generated cases (from live run 2), labelled by the author in `evals/calibration-labels.jsonl`
(13 pass / 17 fail; 15 marked as containing an invented rule). The verifier judged each case on its own.

| | Verifier pass | Verifier fail |
|---|---|---|
| **Human pass** | 8 | 3 |
| **Human fail** | 7 | 8 |

- Verifier errors (output did not match the verdict schema twice): 4 cases (CAL-01, CAL-10, CAL-12, CAL-29), excluded.
- Observed agreement **61.5 %** (n = 26), Cohen's κ **0.249** (fair agreement).
- Invented-rule cases passed by the verifier: **7 of 14** (CAL-11, CAL-15, CAL-17, CAL-22, CAL-24, CAL-27, CAL-30); target 0.

## Root causes of failed runs (from traces)

| Symptom | Cause (Groq error text in `errorDetail`) | Runs |
|---|---|---|
| Generator `provider_error`, ~100 ms | HTTP 413 — a single request larger than the 8 000 tokens/min limit ("Requested 8970") once the agent conversation grows after verifier rejections | Run 4: B-02 (recorded). Run 3: B-02, B-03, B-04 show the same pattern, but run 3 traces predate the `httpStatus` field, so the cause is inferred, not recorded |
| Verifier `rate_limited` | HTTP 429 — 1 000 output tokens/min for `qwen3.8-27b`; recovered by `Retry-After` | Run 3: 12 of 24 verifier attempts; run 4: 1 of 10 |
| Everything after 23:06 UTC in run 4 | HTTP 429 — 200 000 tokens/day for `gpt-oss-120b` (`Retry-After` 6–40 min, longer than the agent allows) | Run 4: B-05 (step 6), X-01…X-05 |
| One lost step | HTTP 400 `tool_use_failed` — malformed tool-call JSON; returned to the model as a tool error | Run 4: B-01 |
| B-05 `no_tool_call` | The generator answered with text instead of calling `finish` twice after saving cases | Run 3 |

## System vs. baselines (same benchmark B-01…B-05)

| | Rule-based, no AI ([demo-baseline-agent.md](evaluation/demo-baseline-agent.md)) | One LLM call, no agent ([run 2](evaluation/live-groq-run2-prompt-v2.md)) | Agent + verifier ([run 3](evaluation/live-groq-run3-agent.md)) |
|---|---|---|---|
| Scenario recall, all | 22/30 (73 %) | 30/30 (100 %) | 29/30 (97 %) |
| Scenario recall, held-out B-04…B-05 | 4/12 (33 %) | 12/12 (100 %) | 11/12 (92 %) |
| Analysis topic recall | 10/15 (67 %) | 13/15 (87 %) | 14/15 (93 %) |
| Flag accuracy on X-01…X-05 | 4/5 (heuristic) | not measured (the refusal set did not exist yet) | 5/5 |
| Every saved case checked by a second model | no | no | yes |

Conclusion: the agent does **not** beat a single LLM call on keyword recall (29/30 vs 30/30, n = 30 — the
difference is one scenario and within noise). What it adds is the ability to refuse/flag inputs (5/5) and a
verifier gate on every save; the gate itself is only partly reliable (κ 0.249, 7 of 14 invented rules passed).
The rule-based baseline is labelled DEMO (not AI); B-01…B-03 were used to write its rules, so only its held-out
score (33 %) is a fair comparison.

## Budget stop (component ②)

[budget-stop-demo.md](evaluation/budget-stop-demo.md): `npm run eval:budget-stop` runs the offline demo provider
with `AGENT_MAX_STEPS=2`; every benchmark run and X-05 ends with stop reason `max_steps` after 2 steps (the report
header records the budget). Unit tests in `tests/unit/agent-loop.test.ts` cover the step, token and time limits.

## Tests (offline)

- Vitest: 120 tests in 15 files pass (unit + integration, mocked providers).
- Playwright E2E: 4 tests pass (production build, demo mode), including the agent run summary and the flag
  banner (`tests/e2e/workflow.spec.ts`, screenshots `docs/screenshots/14-run-summary.png`, `15-flag-banner.png`).
- ESLint and `tsc --noEmit`: clean.

Token usage and cost are in [cost.md](cost.md); limitations in [limits.md](limits.md).
