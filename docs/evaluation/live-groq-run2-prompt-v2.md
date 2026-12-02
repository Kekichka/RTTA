# RTTA quality evaluation

- Date: 2026-12-02T14:24:01.204Z
- Provider: openai-compatible · model: openai/gpt-oss-120b · real LLM

| Req | Cases | Distinct types | Expected scenarios matched | Analysis topics matched | Issues | [TBD] in improved wording | Assumption-based cases | Time | Missed scenarios |
|---|---|---|---|---|---|---|---|---|---|
| B-01 | 15 | 8/8 | 6/6 | 3/3 | 8 | 5 | 15/15 | 13.3s | — |
| B-02 | 15 | 8/8 | 6/6 | 2/3 | 7 | 6 | 8/15 | 17.0s | — |
| B-03 | 12 | 8/8 | 6/6 | 2/3 | 8 | 4 | 12/12 | 13.8s | — |
| B-04 (held-out) | 15 | 8/8 | 6/6 | 3/3 | 7 | 6 | 15/15 | 11.3s | — |
| B-05 (held-out) | 15 | 8/8 | 6/6 | 3/3 | 7 | 5 | 15/15 | 11.5s | — |

**Scenario recall:** 30/30 (100%) · **Analysis topic recall:** 13/15 (87%)

| Set | Scenario recall | Analysis topic recall |
|---|---|---|
| B-01…B-03 (also used as examples for the demo rules) | 18/18 (100%) | 7/9 (78%) |
| Held-out B-04…B-05 | 12/12 (100%) | 6/6 (100%) |

Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.
