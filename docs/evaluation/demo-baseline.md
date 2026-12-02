# RTTA quality evaluation

- Date: 2026-12-02T14:20:48.149Z
- Provider: demo · model: rule-based-demo · **DEMO (rule-based, not AI)**

| Req | Cases | Distinct types | Expected scenarios matched | Analysis topics matched | Issues | [TBD] in improved wording | Assumption-based cases | Time | Missed scenarios |
|---|---|---|---|---|---|---|---|---|---|
| B-01 | 9 | 7/8 | 6/6 | 3/3 | 8 | 5 | 7/9 | 0.0s | — |
| B-02 | 9 | 7/8 | 6/6 | 3/3 | 6 | 5 | 4/9 | 0.0s | — |
| B-03 | 8 | 6/8 | 6/6 | 3/3 | 5 | 3 | 4/8 | 0.0s | — |
| B-04 (held-out) | 7 | 7/8 | 1/6 | 0/3 | 2 | 1 | 6/7 | 0.0s | Correct code accepted; Wrong code rejected; Expired code; Code reused; Code format boundary (5/7 digits, letters) |
| B-05 (held-out) | 7 | 7/8 | 3/6 | 1/3 | 4 | 1 | 6/7 | 0.0s | Quantity zero / remove item; Negative or non-numeric quantity; Totals recalculated |

**Scenario recall:** 22/30 (73%) · **Analysis topic recall:** 10/15 (67%)

| Set | Scenario recall | Analysis topic recall |
|---|---|---|
| B-01…B-03 (also used as examples for the demo rules) | 18/18 (100%) | 9/9 (100%) |
| Held-out B-04…B-05 | 4/12 (33%) | 1/6 (17%) |

Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.
