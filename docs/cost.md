# Cost and token usage

Computed **only** from `docs/traces/*.jsonl` (one line per model-call attempt, written by the eval runners).
Rules: a field the provider did not report is `"не повідомлено"`; it is never counted as 0. Sums below add only
the reported values and state how many calls did not report the field. Failed attempts (HTTP 4xx) have no usage.

## Price

No per-model price is configured (`PRICING` in `lib/ai/models.ts` is empty, decision D16): the Groq pricing page
did not list per-model prices when checked on 2026-12-02, and all runs used the **free tier**, so no money was
spent. **Cost in USD: не повідомлено** for every call.

## Totals, all traces (154 call attempts, 2026-12-02 22:27–23:09 UTC)

| Model | Attempts | Successful | Input tokens | Output tokens | Cached input tokens | Reasoning tokens | Latency, sum |
|---|---|---|---|---|---|---|---|
| `openai/gpt-oss-120b` (analyst + generator) | 85 | 72 | 144 161 (72 reported, 13 не повідомлено) | 62 109 (72 reported, 13 не повідомлено) | 28 672 (30 reported, 55 не повідомлено) | 22 176 (69 reported, 16 не повідомлено) | 168.1 s |
| `qwen/qwen3.8-27b` (verifier) | 69 | 56 | 66 646 (56 reported, 13 не повідомлено) | 17 626 (56 reported, 13 не повідомлено) | не повідомлено (0 of 69 reported) | не повідомлено (0 of 69 reported) | 73.0 s |

Attempt outcomes: 128 ok, 21 `rate_limited` (HTTP 429), 4 `provider_error` (HTTP 413 where recorded),
1 `invalid_response` (HTTP 400 `tool_use_failed`). HTTP status is recorded only in run 4 (9 attempts with a status).

## Per run and role

| Run (trace file) | Role | Attempts (ok) | Input tokens | Output tokens | Cached input | Latency median / p95 |
|---|---|---|---|---|---|---|
| Run 3 (`eval-…22-27-55-140Z`) | analyst | 5 (5) | 2 624 | 8 322 | не повідомлено (0 of 5) | 3.3 s / 4.4 s |
| | generator | 40 (35) | 75 217 (+5 не повідомлено) | 25 611 (+5 не повідомлено) | 14 592 (13 reported, 27 не повідомлено) | 0.5 s / 6.2 s |
| | verifier | 24 (12) | 23 099 (+12 не повідомлено) | 11 021 (+12 не повідомлено) | не повідомлено | 0.3 s / 6.8 s |
| Calibration (`calibration-…22-48-27-937Z`) | verifier | 35 (35) | 20 297 | 2 769 | не повідомлено | 0.4 s / 1.6 s |
| Run 4 (`eval-…22-51-21-772Z`) | analyst | 5 (5) | 2 624 | 7 682 | 256 (1 reported, 4 не повідомлено) | 3.7 s / 5.5 s |
| | generator | 35 (27) | 63 696 (+8 не повідомлено) | 20 494 (+8 не повідомлено) | 13 824 (16 reported, 19 не повідомлено) | 0.5 s / 6.2 s |
| | verifier | 10 (9) | 23 250 (+1 не повідомлено) | 3 836 (+1 не повідомлено) | не повідомлено | 0.9 s / 2.9 s |

Latency is per attempt, including failed ones; it excludes the time the runner waited for rate limits.

## Free-tier budget observations

- `gpt-oss-120b` has a **200 000 tokens/day** limit; Groq counted 196 374 tokens used when run 4 hit it at
  23:06 UTC (the figure includes earlier calls the same day that are not in these traces). Two full eval runs
  plus analysis therefore do not fit into one day's free quota.
- Per-minute limits (8 000 TPM for `gpt-oss-120b`, 1 000 output TPM for `qwen3.8-27b`) are described in
  [limits.md](limits.md).

## How to reproduce

`node scripts/trace-stats.mjs docs/traces/*.jsonl` prints the per-file, per-role figures: it groups by `model`
and `role`, sums numeric fields and counts non-numeric ones as "не повідомлено". The all-traces totals above are the same sums grouped by `model` only.
