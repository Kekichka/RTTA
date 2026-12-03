# Limits and known failure modes

Measured limits of the RTTA agent pipeline (live Groq free-tier runs of 2026-12-02, see
[results.md](results.md)) plus design limits. Every number below comes from `docs/evaluation/*` reports or
`docs/traces/*.jsonl`.

## 1. Targets that were missed

| Target | Result | Status |
|---|---|---|
| 0 human-labelled invented rules pass the verifier gate | 7 of the 14 invented-rule cases the verifier answered were passed (`docs/evaluation/verifier-calibration-run1.md`) | **missed** |

The verifier (`qwen/qwen3.8-27b`) agrees with the author's labels only moderately: observed agreement 61.5 %,
Cohen's κ 0.249 on 26 cases ("fair" agreement on the usual Landis–Koch scale). It reliably rejects cases
with explicit invented values (HTTP status codes, exact error texts, thumbnail sizes, refunds), but passes
cases whose invented rule is phrased as ordinary system behaviour. It also flagged 3 of 11 human-"pass" cases.
**The verifier gate therefore reduces, but does not remove, invented rules; human review remains required.**

The prompt was not tuned on the calibration set after seeing these results: tuning on the same 30 cases would
overfit and make the κ meaningless. A fix needs a separate, held-out calibration set.

## 2. Provider limits (Groq free tier) and their effect

| Limit (from Groq error messages in the traces) | Effect observed | Handling |
|---|---|---|
| `openai/gpt-oss-120b`: 8 000 tokens per minute; a **single request** whose estimated size exceeds this is rejected with **HTTP 413** ("Request too large … Limit 8000, Requested 8970") | Agent runs whose conversation grew past ~8k estimated tokens (after one or two verifier rejections) stopped with `error` | None possible on this tier: waiting does not help. Fix options: trim older tool results from the agent context, or a paid tier (not enabled, needs the author's permission) |
| `qwen/qwen3.8-27b`: **1 000 output tokens per minute** (OTPM) | Verifier calls hit HTTP 429 (run 3: 12 of 24 attempts) and were retried after `Retry-After` (a few seconds, e.g. "try again in 2.4s") | `Retry-After` wait, ≤ 3 retries, pacing from `x-ratelimit-*` headers |
| `openai/gpt-oss-120b`: **200 000 tokens per day** (TPD) | Run 4 hit it at 23:06 UTC; `Retry-After` 6–40 min exceeds the agent's 60 s wait cap, so B-05 and all 5 refusal inputs were not evaluated | None on the free tier; spread live runs over days |
| `gpt-oss-120b` tool calls with malformed JSON arguments → HTTP 400 `tool_use_failed` | One step per occurrence lost | Mapped to `invalid_response`; returned to the model as a tool error (the loop recovers) |

Runs 3 and 4 show the pipeline is **not reliable on the free tier** for requirements where the verifier
rejects cases: those conversations grow until a request exceeds the per-request ceiling.

## 3. Agent behaviour

- `no_tool_call`: the generator sometimes ends with plain text instead of calling `finish` after saving cases;
  the loop nudges once, then stops. Saved cases are kept, so the outcome is usable but the stop is not clean.
- Verifier rejection rate is high (run 3: 32 of 86 candidate cases, 37 %; run 4: 25 of 71, 35 %); combined with §1 this means the gate
  both rejects acceptable cases and passes some invented rules.
- The verifier occasionally returns output that does not match the verdict schema (calibration: 4 of 30 cases
  failed twice). The exact mismatch was not captured in that run; the calibration runner now records the
  redacted error detail. Fail-closed design: nothing is saved when the verifier fails.

## 4. Measurement limits

- One model pair, small benchmark (5 requirements + 5 refusal inputs), two live runs of the agent pipeline;
  the refusal set was measured only once (run 3, n = 5). Results are indicative, not statistically significant.
- Run 3 traces predate the `httpStatus`/`errorDetail` fields; the cause of its three generator errors (likely
  HTTP 413, as in run 4) is inferred, not recorded. Scenario matching is keyword-based and only approximates relevance.
- The refusal inputs were written by the coding agent (decision E2), the calibration labels by the author alone
  (one rater; no inter-rater agreement between humans).
- Calibration cases come from live run 2 (single-call generator, before the agent pipeline), so they measure the
  verifier as a judge, not the distribution of cases the agent produces.
- Groq reports `cached_tokens` only for some calls and never `reasoning_tokens` for qwen; such fields are
  "не повідомлено" and are excluded from sums (see [cost.md](cost.md)). No verified price exists, so cost is
  "не повідомлено".

## 5. Design limits (unchanged from the MVP)

- Single-user local app: no authentication or multi-user access control.
- Plain text / Markdown import only (no PDF/DOCX).
- SQLite file storage; serverless hosting would need an external database.
- Requirement → test case is one-to-many; no links to defects or code.
- The Ollama profile is configured and unit-tested but has not been run against a real Ollama server.
