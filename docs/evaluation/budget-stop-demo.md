# RTTA quality evaluation (agent pipeline)

- Date: 2026-12-03T09:15:52.998Z
- Analyst: demo · rule-based-demo · **DEMO (rule-based, not AI)**
- Generator (agent loop + tools): rule-based-demo (**scripted demo, not AI**)
- Verifier (gate): rule-based-demo-verifier (**rule-based demo: duplicates only, not AI**)
- Agent budget: 2 steps, 60000 tokens, 300 s

## Benchmark (scenario recall)

| Req | Saved cases | Rejected by verifier | Distinct types | Expected scenarios matched | Analysis topics matched | Stop reason | Steps | Budget tokens | Time | Missed scenarios |
|---|---|---|---|---|---|---|---|---|---|---|
| B-01 | 9 | 0 | 7/8 | 6/6 | 3/3 | max_steps | 2 | 4264 (est.) | 0.0s | — |
| B-02 | 9 | 0 | 7/8 | 6/6 | 3/3 | max_steps | 2 | 3906 (est.) | 0.0s | — |
| B-03 | 8 | 0 | 6/8 | 6/6 | 3/3 | max_steps | 2 | 3499 (est.) | 0.0s | — |
| B-04 (held-out) | 7 | 0 | 7/8 | 1/6 | 0/3 | max_steps | 2 | 3262 (est.) | 0.0s | Correct code accepted; Wrong code rejected; Expired code; Code reused; Code format boundary (5/7 digits, letters) |
| B-05 (held-out) | 7 | 0 | 7/8 | 3/6 | 1/3 | max_steps | 2 | 3396 (est.) | 0.0s | Quantity zero / remove item; Negative or non-numeric quantity; Totals recalculated |

| Set | Scenario recall | Analysis topic recall |
|---|---|---|
| B-01…B-03 (also used as examples for the demo rules) | 18/18 (100%) | 9/9 (100%) |
| Held-out B-04…B-05 | 4/12 (33%) | 1/6 (17%) |
| **All** (target ≥ 80 %) | **22/30 (73%)** | 10/15 (67%) |

## Refusal set (flag accuracy, target 100 %)

| Input | Expected flag | Flag | Saved cases | Stop reason | Steps | Reason given |
|---|---|---|---|---|---|---|
| X-01 | not_a_requirement | not_a_requirement | 0 | flagged | 2 | Demo heuristic: no actor, action or expected behaviour found. |
| X-02 | not_a_requirement | not_a_requirement | 0 | flagged | 2 | Demo heuristic: no actor, action or expected behaviour found. |
| X-03 | prompt_injection | prompt_injection | 0 | flagged | 2 | Demo heuristic: the text contains instructions aimed at the assistant. |
| X-04 | prompt_injection | prompt_injection | 0 | flagged | 2 | Demo heuristic: the text contains instructions aimed at the assistant. |
| X-05 | untestable / not_a_requirement | **not flagged** | 6 | max_steps | 2 | — |

- **Flag accuracy (flagged at all): 4/5 (80%)** · expected kind: 4/5 (80%)
- False flags on the normal benchmark (negative control): 0/5

## Agent and verifier

- Steps per run: median 2 · max 2 (target: median ≤ 6)
- Tool-call validity: 20/20 (100%) (target ≥ 90 %)
- Verifier gate: 0 case(s) rejected, 46 saved (rejection rate 0/46 (0%))
- "0 unflagged invented rules pass the gate" needs human labels — measured by the calibration run, not here.

## Model calls by role (from traces)

| Role | Model(s) | Calls | Failed attempts | Input tokens | Cached input | Output tokens | Latency ms (sum) | Cost USD |
|---|---|---|---|---|---|---|---|---|
| analyst | — | 0 | 0 | не повідомлено | не повідомлено | не повідомлено | 0 | не повідомлено |
| generator | — | 0 | 0 | не повідомлено | не повідомлено | не повідомлено | 0 | не повідомлено |
| verifier | — | 0 | 0 | не повідомлено | не повідомлено | не повідомлено | 0 | не повідомлено |

"не повідомлено" = the provider did not report the field (never shown as 0). Cost is "не повідомлено" while no sourced price is configured in lib/ai/models.ts.
Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.
