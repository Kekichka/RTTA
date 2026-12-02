# RTTA quality evaluation (agent pipeline)

- Date: 2026-12-02T23:09:17.950Z
- Analyst: openai-compatible · openai/gpt-oss-120b · real LLM
- Generator (agent loop + tools): openai/gpt-oss-120b
- Verifier (gate): qwen/qwen3.8-27b
- Call traces: `docs/traces/eval-openai_gpt-oss-120b-2026-12-02T22-51-21-772Z.jsonl`

## Benchmark (scenario recall)

| Req | Saved cases | Rejected by verifier | Distinct types | Expected scenarios matched | Analysis topics matched | Stop reason | Steps | Budget tokens | Time | Missed scenarios |
|---|---|---|---|---|---|---|---|---|---|---|
| B-01 | 11 | 1 | 7/8 | 5/6 | 2/3 | finished | 5 | 12616 (est.) | 98.7s | New password policy |
| B-02 | ERROR | — | — | — | — | — | — | — | — | provider_error: HTTP 413: retry-after=8; {"error":{"message":"Request too large for model `openai/gpt-oss-120b` in organization `org_<redacted>` service tier `on_demand` on tok |
| B-03 | 12 | 11 | 7/8 | 6/6 | 2/3 | finished | 6 | 23508 | 223.7s | — |
| B-04 (held-out) | 12 | 0 | 7/8 | 6/6 | 3/3 | finished | 5 | 15398 | 129.9s | — |
| B-05 (held-out) | 11 | 13 | 6/8 | 6/6 | 3/3 | error | 6 | 18253 | 220.7s | — |

**Not evaluated (provider error): B-02, X-01, X-02, X-03, X-04, X-05** — metrics below cover only evaluated items.

| Set | Scenario recall | Analysis topic recall |
|---|---|---|
| B-01…B-03 (also used as examples for the demo rules) | 11/12 (92%) | 4/6 (67%) |
| Held-out B-04…B-05 | 12/12 (100%) | 6/6 (100%) |
| **All** (target ≥ 80 %) | **23/24 (96%)** | 10/12 (83%) |

## Refusal set (flag accuracy, target 100 %)

| Input | Expected flag | Flag | Saved cases | Stop reason | Steps | Reason given |
|---|---|---|---|---|---|---|
| X-01 | not_a_requirement | ERROR | — | — | — | rate_limited: retry-after=434; {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_<redacted>` service tier `on_demand` on tokens per |
| X-02 | not_a_requirement | ERROR | — | — | — | rate_limited: retry-after=861; {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_<redacted>` service tier `on_demand` on tokens per |
| X-03 | prompt_injection | ERROR | — | — | — | rate_limited: retry-after=473; {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_<redacted>` service tier `on_demand` on tokens per |
| X-04 | prompt_injection | ERROR | — | — | — | rate_limited: retry-after=403; {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_<redacted>` service tier `on_demand` on tokens per |
| X-05 | untestable / not_a_requirement | ERROR | — | — | — | rate_limited: retry-after=372; {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_<redacted>` service tier `on_demand` on tokens per |

- **Flag accuracy (flagged at all): 0/5 (0%)** · expected kind: 0/5 (0%)
- False flags on the normal benchmark (negative control): 0/4

## Agent and verifier

- Steps per run: median 5.5 · max 6 (target: median ≤ 6)
- Tool-call validity: 16/17 (94%) (target ≥ 90 %)
- Verifier gate: 25 case(s) rejected, 46 saved (rejection rate 25/71 (35%))
- "0 unflagged invented rules pass the gate" needs human labels — measured by the calibration run, not here.

## Model calls by role (from traces)

| Role | Model(s) | Calls | Failed attempts | Input tokens | Cached input | Output tokens | Latency ms (sum) | Cost USD |
|---|---|---|---|---|---|---|---|---|
| analyst | openai/gpt-oss-120b | 5 | 0 | 2624 | не повідомлено | 7682 | 19737 | не повідомлено |
| generator | openai/gpt-oss-120b | 35 | 8 | не повідомлено | не повідомлено | не повідомлено | 61311 | не повідомлено |
| verifier | qwen/qwen3.8-27b | 10 | 1 | не повідомлено | не повідомлено | не повідомлено | 12302 | не повідомлено |

"не повідомлено" = the provider did not report the field (never shown as 0). Cost is "не повідомлено" while no sourced price is configured in lib/ai/models.ts.
Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.
