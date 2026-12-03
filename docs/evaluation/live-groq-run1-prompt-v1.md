# RTTA quality evaluation

- Date: 2026-12-02T14:13:11.157Z
- Provider: openai-compatible · model: openai/gpt-oss-120b · real LLM

| Req | Cases | Distinct types | Expected scenarios matched | Analysis topics matched | Issues | Assumption-based cases | Time | Missed scenarios |
|---|---|---|---|---|---|---|---|---|
| B-01 | 13 | 6/8 | 6/6 | 3/3 | 6 | 13 | 8.6s | — |
| B-02 | 12 | 8/8 | 6/6 | 3/3 | 6 | 12 | 10.4s | — |
| B-03 | 12 | 8/8 | 6/6 | 3/3 | 7 | 12 | 11.4s | — |
| B-04 (held-out) | 14 | 7/8 | 6/6 | 3/3 | 6 | 14 | 10.4s | — |
| B-05 (held-out) | 15 | 8/8 | 6/6 | 3/3 | 6 | 15 | 15.4s | — |

**Scenario recall:** 30/30 (100%) · **Analysis topic recall:** 15/15 (100%)

| Set | Scenario recall | Analysis topic recall |
|---|---|---|
| B-01…B-03 (also used as examples for the demo rules) | 18/18 (100%) | 9/9 (100%) |
| Held-out B-04…B-05 | 12/12 (100%) | 6/6 (100%) |

Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.
