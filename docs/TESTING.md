# RTTA — Testing

All results below were produced by actually running the commands on 2026-12-02.

## Environment

| Item | Value |
|---|---|
| OS | Windows 11 Home (10.0.26300) |
| Node.js / npm | 24.14.0 / 10.2.5 |
| Framework | Next.js 16.3.4 (Turbopack), React 19.2.8 |
| Unit/integration | Vitest 5.1.2 (Vite 7.3.8), in-memory SQLite per test |
| E2E | Playwright 1.65.2, system Microsoft Edge (Chromium), production build (`next start`), `AI_PROVIDER=demo`, isolated DB |
| AI provider during tests | Automated tests: mocked (fake provider / mocked `fetch` / fake Anthropic client) and the rule-based demo provider — they never call a real API. Live quality evaluation and the manual UI check: **Groq, model `openai/gpt-oss-120b`** (OpenAI-compatible endpoint, free tier). |

## Strategy

| Level | Scope | Files |
|---|---|---|
| Unit | Pure logic: coverage, CSV/JSON export, AI output parsing & validation, provider adapters (request shape, error mapping, timeouts, refusals), provider configuration, demo provider | `tests/unit/*.test.ts` |
| Integration | Repository over real SQLite (CRUD, ID numbering, cascades, review rules, link integrity, persistence to a file) and route handlers + services (validation, 404s, workflow, AI error mapping, retry, export) | `tests/integration/*.test.ts` |
| End-to-end | Full user workflow in a real browser against a production build | `tests/e2e/workflow.spec.ts` |
| Quality evaluation | Manually prepared benchmark of 5 requirements (3 + 2 held-out) × 6 expected scenarios × 3 expected analysis topics | `tests/eval/*` (`npm run eval`) |
| Static | ESLint (Next core-web-vitals + TypeScript rules), `tsc --noEmit` | — |

## Results

| Command | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | passed |
| `npm test` | **13 files, 117 tests passed, 0 failed** (2026-12-03) |
| `npm run build` | compiled successfully, 16 routes |
| `npm run test:e2e` | **4 passed, 0 failed** (workflow, tabs/TBD/stale/navigation, mobile, agent run summary + flag banner) |
| `AI_PROVIDER=demo npm run eval` | ran; demo baseline in `docs/evaluation/demo-baseline.md` |
| live eval with Groq (`node --env-file=.env … vitest.eval.config.ts`) | single-call runs 1–2 (`docs/evaluation/live-groq-run1/2-*.md`); agent-pipeline runs 3–4 and verifier calibration — summary in [results.md](results.md) |

### Coverage of the required checks

| Required check | Where verified |
|---|---|
| Requirement creation and editing | repo: *creates, edits and lists requirements*; E2E (create, empty-form validation) |
| Requirement analysis | api: *analyses, generates drafts…*; providers: adapters; E2E (demo analysis panel) |
| Test case generation | api + E2E; validate: dedupe/limits |
| Editing and approval | repo: *marks content edits…*; api: approve, invalid status → 400; E2E (edit, approve, reject) |
| Deletion | repo: *deletes test cases*, cascades; E2E (delete with confirmation) |
| Traceability relationships | repo: *rejects links to missing or foreign requirements*; coverage: orphan/duplicate rows |
| Coverage calculation | coverage.test.ts (0 %, 25 %, 33 %, rejected ignored); api (0 % → 100 %); E2E (100 % → 50 %) |
| CSV export | export.test.ts (escaping, formula injection, BOM, columns); api (headers, rows, edited data); E2E (downloaded file) |
| JSON export | export.test.ts; api (filters, human-readable IDs); E2E (downloaded file) |
| Data persistence | repo: *keeps all data after the database file is closed and reopened*; E2E (page reload) |
| Empty / invalid input | api: 400 for blank name, invalid JSON, short requirement, bad status, empty steps; E2E empty form |
| Malformed AI responses | validate: non-JSON, wrong enum, missing fields; providers: invalid JSON/schema, empty, truncated; api: retry once then 502 |
| API errors / timeouts | providers: 401→auth, 429→rate_limited, 500→provider_error, network, abort timeout, SDK error classes, refusal; api: 504/429/502/503 mapping, nothing stored |
| Loading states | implemented in UI (spinners, skeletons, disabled buttons); exercised implicitly by E2E waits — not asserted separately |
| Stale analysis / outdated cases | staleness.test.ts (fingerprint, legacy snapshots, outdated cases); repo (title-only edit, no-op save); api (stale analysis not used for generation); E2E (banner text, re-analyse) |
| Workspace tabs, `[TBD]` markers, navigation | E2E: tab counts and URL state, TBD badges and *Apply to requirement*, stepper/RTM links open the filtered Test Suite with the case focused, provider status dialog without secrets |
| Transient provider errors / rate limits | providers: one retry on HTTP 503, one retry on 429 with short `Retry-After`, no retry for long waits or 401; `max_completion_tokens` sent |
| Echoed prompt scaffolding | validate: `<requirement>` tags / `Title:` line / repeated title removed from improved wording |
| Missing configuration | providers: demo fallback with explanatory note, unknown provider, key without model; api: `/api/status` reports demo |
| Agent loop, tools, verifier gate | agent-loop.test.ts (every stop reason, budgets, nudges), agent-tools.test.ts (tool errors returned to the model, verifier gate, replace drafts), verifier.test.ts (schema, retry, fail-closed), chat.test.ts (OpenAI/Anthropic tool formats, Retry-After, pacing, HTTP status + redacted error detail in traces); E2E: run summary and flag banner |
| Duplicate / missing relationships | coverage: duplicate rows ignored, orphan cases reported; repo: missing/foreign requirement rejected |

## Quality evaluation of generated output

Method (`tests/eval/benchmark.ts`, `tests/eval/quality.eval.ts`):

1. Five requirements written by hand: B-01 password reset, B-02 order cancellation window, B-03 profile picture
   upload, and two **held-out** items — B-04 SMS login code, B-05 cart item quantity.
2. For each, six scenarios a tester would expect (e.g. *expired reset link*, *boundary at 30 minutes*,
   *file larger than 5 MB*) and three analysis topics (e.g. *link lifetime*, *refund handling*).
3. The configured provider analyses and generates; a scenario counts as found if a case's text matches its
   regular expression, a topic if the analysis text matches. Reported per requirement: cases, distinct types,
   scenario recall, topic recall, issues, `[TBD]` markers in the improved wording, assumption-based cases, time.
   The raw model outputs are saved next to the report (`*.outputs.json`) for manual review.

Why held-out items: when the demo rules were extended, B-01…B-03 served as examples, so demo scores on them say
nothing about quality. B-04/B-05 are domains without dedicated demo rules; results are reported for both sets.

### Demo baseline (rule-based, not AI) — `docs/evaluation/demo-baseline.md`

| Set | Scenario recall | Topic recall |
|---|---|---|
| B-01…B-03 (rules written with these examples) | 18/18 (100 %) | 9/9 (100 %) |
| Held-out B-04…B-05 | 4/12 (33 %) | 1/6 (17 %) |

The 100 % on the first set is overfitting by construction; the held-out result is the meaningful demo number.

### Real LLM — Groq, `openai/gpt-oss-120b` (2026-12-02)

| Run | Prompt | Scenario recall (all / held-out) | Topic recall (all / held-out) | Cases per req. | Distinct types | Time per req. |
|---|---|---|---|---|---|---|
| 1 — `live-groq-run1-prompt-v1.md` | first version | 30/30 (100 %) / 12/12 | 15/15 (100 %) / 6/6 | 12–15 | 6–8 of 8 | 8.6–15.4 s |
| 2 — `live-groq-run2-prompt-v2.md` | revised (see below) | 30/30 (100 %) / 12/12 | 13/15 (87 %) / 6/6 | 12–15 | 8 of 8 | 11.3–17.0 s |

Run 2 missed the topics *partial cancellation* (B-02) and *visibility / privacy* (B-03). Each run is a single
sample (temperature 0.2), so the 15/15 → 13/15 difference is within run-to-run variation and is not evidence that
the prompt change reduced topic coverage.

**Manual review of the outputs (run 1) found problems the keyword metrics do not show:**

- The *improved wording* **added business rules that the requirement does not state** (e.g. "fulfillment = a
  shipping label exists", "a full refund is issued", "a confirmation email is sent") instead of marking them
  `[TBD]`; 0 `[TBD]` markers in the UI check.
- The model echoed the prompt's `<requirement id=…>` tags and `Title:` line into the improved wording.
- Every generated case was flagged `basedOnAssumption` (12/12 … 15/15), which makes the flag uninformative.

**Changes after run 1** (prompt v2 + validation): the improved wording must add no new facts and mark every
unstated value or rule as `[TBD: …]`; assumption-based criteria end with "(assumption)"; `basedOnAssumption` only
when the expected result depends on an unstated rule; echoed tags / title lines are stripped by the validator.

**Run 2 result:** 3–6 `[TBD]` markers per improved wording (UI check: 4), criteria labelled "(assumption)", no
echoed tags. The model still occasionally adds details (e.g. "inventory is restored" in B-02, "POST
/api/profile/picture" in B-03 — the latter is marked TBD). `basedOnAssumption` remains over-used (15/15 in four
items, 8/15 in B-02) — **not solved**; reviewers should not rely on this flag.

**Operational findings:** the Groq free tier allows 8 000 tokens per minute for this model, and one
analysis + generation uses ~8–10 k tokens. The first attempt therefore hit HTTP 429 and an output truncation
(`finish_reason = length`); fixed by sending `max_completion_tokens` (default 16 384) and retrying once after a
short `Retry-After`. The evaluation uses `EVAL_PAUSE_MS=30000` between requirements. Earlier attempts with Google
Gemini (`gemini-3.8-flash`, `gemini-3.7-flash`) failed with HTTP 503 (overloaded), 429 (quota) and timeouts and
produced no results.

### Live check in the application UI

Production build with the Groq configuration, scratch database, requirement B-02:
analysis in 6.4–10.5 s (badge *AI analysis · openai/gpt-oss-120b*), generation of 14 cases in 7.7–13.9 s, all
stored as *Needs review* with source *AI*; provider dialog shows *Live AI*, endpoint `api.groq.com`, "API key:
Configured on the server" and no key material; no browser errors. A generation started immediately after the
analysis hit the per-minute limit (shown as a rate-limit error in the UI); it succeeded after waiting a minute.
Screenshots: `docs/screenshots/09-…13-live-ai-*.png`.

## Known limitations of the test suite

- Automated tests verify the LLM integrations against mocked transports; the live API was exercised only by the
  evaluation and the manual UI check above (one provider/model, two runs).
- Keyword-based scenario matching is a proxy; final judgement of test-case quality requires human review.
- Visual design was checked manually from screenshots (`docs/screenshots/`), not by visual-regression tests.
