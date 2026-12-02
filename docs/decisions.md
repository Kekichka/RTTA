# Design decisions

Decisions that shape RTTA, with the alternatives considered. Dates are when the decision was made. Earlier MVP
decisions are also listed in `planning/IMPLEMENTATION_PLAN.md` ("Decisions").

## Reuse of lab modules

**No lab modules were reused in RTTA.** Every module in this repository was written for this project (decision
confirmed by the author on 2026-12-02).

## MVP (2026-09 … 2026-12-02)

| # | Decision | Alternatives considered | Why |
|---|---|---|---|
| D1 | Single Next.js 16 app (UI + route handlers + services) | Separate backend (FastAPI/Express) | One deployable, one language; the API is small |
| D2 | `node:sqlite`, hand-written SQL in `lib/repo.ts` | better-sqlite3, Prisma | No native build on Windows, no ORM; prints an "experimental" warning on Node 22/24 |
| D3 | One-to-many requirement → test case | Many-to-many RTM | Simplest correct RTM for the scope |
| D4 | Generated cases start as `draft`; regeneration replaces only unreviewed generated drafts | Overwrite everything; versioning | Human review is never lost |
| D5 | Rule-based demo mode, labelled "Demo · not AI" everywhere (UI, exports, reports) | No offline mode; mocked AI answers | Works without a key, never passes simulated output off as AI |
| D6 | zod validation of all LLM output, one retry on invalid output | Trust provider JSON mode | Schema enforcement differs between OpenAI-compatible services |
| D7 | Prompt v2: improved wording adds no facts, unknowns as `[TBD: …]`, assumptions labelled | Prompt v1 | Live run 1 showed invented values in the improved wording (`docs/evaluation/live-groq-run1-prompt-v1.md`) |

## Agent pipeline (2026-12-02)

| # | Decision | Alternatives considered | Why |
|---|---|---|---|
| D8 | Closed components: ① structured outputs + tool calling, ② custom agent loop, ⑤ verifier subagent on a different model; integrated so that generation only works through all three | ③ hybrid RAG over existing requirements/cases; ⑦ multimodal input (UI mock-ups/PDF) | ①②⑤ address the main observed weakness (invented business rules) and fit the existing flow; RAG/multimodal would need new data sources and embeddings |
| D9 | Agent loop written from scratch (`lib/agent/loop.ts`) with step, token and time budgets | Agent frameworks (LangGraph, Vercel AI SDK agents, Anthropic tool runner) | Budgets, stop reasons and tracing must be explicit and testable; no new dependency |
| D10 | Tool errors are returned to the model as tool results, never thrown | Abort the run on the first invalid call | Lets the model correct itself; the step budget bounds the cost |
| D11 | Verifier sees only the requirement and the candidate cases; any issue ⇒ fail; verifier failure ⇒ nothing saved (fail-closed) | Verifier also sees the analysis; save on verifier failure | Isolation avoids inheriting the generator's assumptions; fail-closed serves the target "0 unflagged invented rules pass the gate" |
| D12 | Cloud profile: generator `openai/gpt-oss-120b`, verifier `qwen/qwen3.8-27b` (Groq) | `openai/gpt-oss-20b` (same family as the generator), `openai/gpt-oss-safeguard-20b` (safety classifier) | Different model family; separate Groq rate-limit bucket. IDs were taken from `GET /openai/v1/models` for the project key on 2026-12-02 — the only general chat models listed were gpt-oss-120b, gpt-oss-20b and qwen3.8-27b |
| D13 | Local profile (Ollama): `qwen2.5:7b-instruct` generator, `llama3.1:8b` verifier | No local option | $0 option and privacy; **configured and unit-tested, not yet run against a real Ollama server** |
| D14 | Rate limits: wait for `Retry-After` on 429 (≤ 3 retries, ≤ 60 s, never past the agent deadline) and pace calls from `x-ratelimit-remaining-tokens` / `x-ratelimit-reset-tokens` | Fixed sleeps between calls | Groq free tier allows 8 000 tokens/min per model; a multi-step run would otherwise fail |
| D15 | Per-call JSONL traces; unreported provider fields recorded as `"не повідомлено"`, never 0 | Aggregate counters only | Needed for `docs/cost.md` and honest reporting. In live run 3 Groq reported `cached_tokens` for only 13 of 35 successful `gpt-oss-120b` calls and for none of the `qwen3.8-27b` calls; the rest are "не повідомлено" (an absent field is not assumed to mean 0) |
| D16 | No prices in `lib/ai/models.ts` (`PRICING` empty); cost = `"не повідомлено"` | Copy prices from memory or third-party sites | No primary source could be verified on 2026-12-02 (the Groq pricing page did not list per-model prices); runs used the free tier |
| D17 | Removed the single-call `generate()` from the providers | Keep it as a fallback | A bypass of the verifier gate would contradict the design |
| D18 | Demo verifier checks duplicates only | Heuristic "invented rule" detection | A keyword heuristic cannot judge invented rules; claiming it could would be misleading |

## Evaluation (2026-12-02)

| # | Decision | Why |
|---|---|---|
| E1 | Success targets set by the author: scenario recall ≥ 80 % on the benchmark incl. held-out items; flag accuracy 100 % on non-requirement / prompt-injection inputs; 0 unflagged invented rules passing the verifier gate | Measurable, tied to the observed weakness |
| E2 | **Benchmark change (approved by the author on 2026-12-02):** added the refusal set `evals/refusal-benchmark.ts` (5 inputs: 2 non-requirements, 2 prompt injections, 1 untestable). The 5 original items in `tests/eval/benchmark.ts` are unchanged and act as the negative control | Needed to measure the flag-accuracy target. The inputs were written by the coding agent together with the demo heuristic, so demo results on them are not evidence |
| E3 | Verifier calibration on 30 real generated cases from live run 2 (6 per requirement, evenly spaced, `scripts/make-calibration-set.ts`), labelled by the author only; agreement + Cohen's κ | Judge quality must be measured against human labels, not assumed |
