# RTTA quality evaluation

- Date: 2026-12-02T12:03:40.018Z
- Provider: demo · model: rule-based-demo · **DEMO (rule-based, not AI)**

| Req | Cases | Distinct types | Expected scenarios matched | Analysis topics matched | Issues | Assumption-based cases | Time | Missed scenarios |
|---|---|---|---|---|---|---|---|---|
| B-01 | 5 | 5/8 | 1/6 | 0/3 | 4 | 4 | 0.0s | Unregistered / unknown email; Invalid email format; Expired reset link; Reset link reused; New password policy |
| B-02 | 6 | 6/8 | 4/6 | 0/3 | 3 | 4 | 0.0s | Order already shipped / cancelled; Not logged in |
| B-03 | 6 | 6/8 | 2/6 | 0/3 | 3 | 4 | 0.0s | Valid JPG/PNG upload; Unsupported format; File larger than 5 MB; Disguised file type |

**Scenario recall:** 7/18 (39%) · **Analysis topic recall:** 0/9 (0%)

Matching is keyword-based (see tests/eval/benchmark.ts) and only approximates relevance.
