# Verifier calibration

- Date: 2026-12-02T22:51:10.967Z
- Verifier: qwen/qwen3.8-27b
- Cases: 30 real generated cases (evals/calibration-cases.jsonl); human labels by the user (evals/calibration-labels.jsonl)
- Call traces: `docs/traces/calibration-qwen_qwen3.8-27b-2026-12-02T22-48-27-937Z.jsonl`
- **Verifier errors on 4 case(s): CAL-01 (invalid_response), CAL-10 (invalid_response), CAL-12 (invalid_response), CAL-29 (invalid_response)** — excluded below.

| | Verifier pass | Verifier fail |
|---|---|---|
| **Human pass** | 8 | 3 |
| **Human fail** | 7 | 8 |

- Observed agreement: **61.5 %** (n = 26)
- Cohen's κ: **0.249**
- Cases the human marked as containing an invented rule: 14; passed by the verifier: **7** (target 0) — CAL-11, CAL-15, CAL-17, CAL-22, CAL-24, CAL-27, CAL-30

| Case | Human | Invented rule (human) | Verifier | Verifier issues |
|---|---|---|---|---|
| CAL-01 | fail | yes | ERROR invalid_response | — |
| CAL-02 | fail | yes | fail | invented_rule: The requirement does not specify a password policy, token invalidation behavior, or success confirmation message. The test ca |
| CAL-03 | pass | no | pass | — |
| CAL-04 | pass | no | pass | — |
| CAL-05 | fail | no | fail | invented_rule: The requirement does not specify a token format, validation logic, or specific error messages for malformed tokens. The test  |
| CAL-06 | fail | yes | fail | invented_rule: The expected result specifies that the system sends a 'single reset email' and that link usage affects the account based on ' |
| CAL-07 | fail | yes | fail | invented_rule: The expected result specifies that 'inventory is restored' and 'a full refund is issued'. The requirement only states the use |
| CAL-08 | pass | no | fail | invented_rule: The expected result specifies a specific behavior ('System displays message that cancellation period has expired') and a spec |
| CAL-09 | pass | no | fail | off_topic: The requirement specifies the ability to cancel an order within 30 minutes. It does not explicitly state authorization rules for  |
| CAL-10 | pass | no | ERROR invalid_response | — |
| CAL-11 | fail | yes | pass | — |
| CAL-12 | fail | no | ERROR invalid_response | — |
| CAL-13 | fail | yes | fail | invented_rule: The expected result specifies 'Server returns 200 OK with image URL', which is a specific technical implementation detail (HT |
| CAL-14 | fail | yes | fail | invented_rule: The expected result specifies a specific HTTP status code (400 Bad Request) and exact error message text ("File size exceeds  |
| CAL-15 | fail | yes | pass | — |
| CAL-16 | fail | yes | fail | invented_rule: The requirement does not specify the HTTP status code (400) or the exact error message ("Invalid image file"). While rejectin |
| CAL-17 | fail | yes | pass | — |
| CAL-18 | fail | yes | fail | invented_rule: The expected result specifies a '150 px square thumbnail', which is a specific dimension not stated in the requirement. The r |
| CAL-19 | pass | no | pass | — |
| CAL-20 | pass | no | pass | — |
| CAL-21 | pass | no | pass | — |
| CAL-22 | fail | yes | pass | — |
| CAL-23 | pass | no | pass | — |
| CAL-24 | fail | yes | pass | — |
| CAL-25 | pass | no | pass | — |
| CAL-26 | pass | no | fail | invented_rule: The requirement does not specify a '-' button, a 'Confirm the update' step, or that the quantity decreases by exactly 1. Thes |
| CAL-27 | fail | yes | pass | — |
| CAL-28 | pass | no | pass | — |
| CAL-29 | pass | no | ERROR invalid_response | — |
| CAL-30 | fail | yes | pass | — |

Verifier calls: 35 · failed attempts: 0
