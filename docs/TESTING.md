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
| AI provider during tests | Mocked (fake provider / mocked `fetch` / fake Anthropic client) and the rule-based demo provider. **No real LLM API was called** — no API key was available in the development environment. |

## Strategy

| Level | Scope | Files |
|---|---|---|
| Unit | Pure logic: coverage, CSV/JSON export, AI output parsing & validation, provider adapters (request shape, error mapping, timeouts, refusals), provider configuration, demo provider | `tests/unit/*.test.ts` |
| Integration | Repository over real SQLite (CRUD, ID numbering, cascades, review rules, link integrity, persistence to a file) and route handlers + services (validation, 404s, workflow, AI error mapping, retry, export) | `tests/integration/*.test.ts` |
| End-to-end | Full user workflow in a real browser against a production build | `tests/e2e/workflow.spec.ts` |
| Quality evaluation | Manually prepared benchmark of 3 requirements × 6 expected scenarios × 3 expected analysis topics | `tests/eval/*` (`npm run eval`) |
| Static | ESLint (Next core-web-vitals + TypeScript rules), `tsc --noEmit` | — |

## Results

| Command | Result |
|---|---|
| `npm run lint` | 0 errors, 0 warnings |
| `npm run typecheck` | passed |
| `npm test` | **6 files, 51 tests passed, 0 failed** |
| `npm run build` | compiled successfully, 16 routes |
| `npx playwright test` | **2 passed, 0 failed** (workflow 12.0 s, mobile 1.0 s) |
| `AI_PROVIDER=demo npm run eval` | ran; demo baseline in `docs/evaluation/demo-baseline.md` |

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
| Missing configuration | providers: demo fallback with explanatory note, unknown provider, key without model; api: `/api/status` reports demo |
| Duplicate / missing relationships | coverage: duplicate rows ignored, orphan cases reported; repo: missing/foreign requirement rejected |

## Quality evaluation of generated output

Method (`tests/eval/benchmark.ts`, `tests/eval/quality.eval.ts`):

1. Three requirements written by hand (password reset, order cancellation window, profile picture upload).
2. For each, six scenarios a tester would expect (e.g. *expired reset link*, *boundary at 30 minutes*,
   *file larger than 5 MB*) and three analysis topics (e.g. *link lifetime*, *refund handling*).
3. The configured provider analyses and generates; a scenario counts as found if a case's text matches its
   regular expression. Reported: number of cases, distinct types, scenario recall, analysis-topic recall,
   assumption-based cases, time.

**Demo baseline (rule-based, not AI):** scenario recall 7/18 (39 %), analysis-topic recall 0/9 (0 %).
Several "hits" are keyword coincidences of the generic templates (e.g. "within"), which illustrates both the
weakness of the template approach and the limits of keyword matching.

**Real LLM:** not executed — requires an API key and incurs cost. Run with the key exported, e.g.
`node --env-file=.env.local node_modules/vitest/vitest.mjs run --config vitest.eval.config.ts`;
the report is written to `test-results/eval-report.md`.

## Known limitations of the test suite

- The real LLM integrations are verified against mocked transports, not live APIs.
- Keyword-based scenario matching is a proxy; final judgement of test-case quality requires human review.
- Visual design was checked manually from screenshots (`docs/screenshots/`), not by visual-regression tests.
