# RTTA — Requirement-to-Test Agent

RTTA is a compact web application that uses a large language model (LLM) to **analyse software requirements**
and **turn them into structured, reviewable test cases**.

**Requirement → Analysis → Test generation → Human review → Traceability → Export**

![Workspace](docs/screenshots/02-workspace.png)

Test generation is an **agent**: a custom loop with step/token/time budgets drives the generator model, which
acts only through validated tools (read the requirement, list existing cases, save, flag), and every save passes an
independent **verifier on a different model** before anything is stored. See [docs/architecture.md](docs/architecture.md)
and the specs in [docs/specs/](docs/specs/).

## Task

- **Task.** RTTA turns a natural-language software requirement into reviewable test cases and flags inputs that are not testable requirements.
- **User.** A QA engineer or student tester who receives user stories and must write a first draft of test cases for them.
- **Input.** Requirement text (typed, or imported from `.txt`/`.md`) inside a project.
- **Output.** Analysis (ambiguities, questions, improved wording) and structured test cases stored as "Needs review"; after human approval they appear in the traceability matrix and are exported as CSV/JSON for a test-management tool.

**What it does not do (limits).**
- *Domain:* only functional test design from text — no test execution, no automation code, no PDF/image requirements.
- *Technical:* single-user local app on SQLite; the free-tier provider limits (8 000 tokens/min, 200 000 tokens/day for the generator) bound how many requirements one run can process ([docs/limits.md](docs/limits.md)).
- *Ethical / legal:* output is a draft for a human, never an approved test suite; requirement text is untrusted data, never instructions; no personal or employer data in the repository or the evaluation sets.

**Baseline.** Two baselines without the agent, measured on the same benchmark: a rule-based generator (demo provider, no AI) and a single LLM call without tools or verifier ([docs/results.md](docs/results.md#system-vs-baselines-same-benchmark-b-01b-05)).

**Three course components and their role.**

| # | Component | Role in the scenario | Code | Own number |
|---|---|---|---|---|
| ① | Structured output and tool calling | The generator acts only through 5 zod-validated tools (read requirement, list cases, save, flag, finish); invalid calls come back as tool errors | `src/agent/tools.ts` | tool-call validity 94 % (runs 3 and 4) |
| ② | Custom agent loop | Drives generation step by step and stops it on the step / token / time budget | `src/agent/loop.ts` | median 3 steps (run 3); budget stop recorded in `docs/evaluation/budget-stop-demo.md` |
| ⑤ | Verifier on a different model | Gates every save: a second model (`qwen3.8-27b`) checks each case against the requirement, fail-closed | `src/agent/verifier.ts` | κ 0.249 vs. human labels; 7 of 14 invented rules passed |

## Success criteria

Set by the author on 2026-12-02 ([docs/decisions.md](docs/decisions.md), E1). Measured with `npm run eval`
(benchmark + refusal set) and `npm run calibrate` (verifier vs. human labels):

| Metric | Target | Where measured |
|---|---|---|
| Scenario recall on the benchmark, incl. held-out items B-04…B-05 | **≥ 80 %** | `tests/eval/quality.eval.ts` on `tests/eval/benchmark.ts` |
| Flag accuracy on non-requirement / prompt-injection inputs | **100 %** | same runner on `evals/refusal-benchmark.ts` |
| Invented rules (human-labelled) that pass the verifier gate | **0** | `tests/eval/calibration.eval.ts` on `evals/calibration-*.jsonl` |

Results of the live runs (2026-12-02): recall and refusal targets met, invented-rule target **missed** — see [docs/results.md](docs/results.md), [docs/limits.md](docs/limits.md) and [docs/cost.md](docs/cost.md).

## Features

| Screen | What you can do |
|---|---|
| **Landing** (`/`) | Product overview and entry to the app |
| **Workspace** (`/workspace`) | Create projects; add, edit, delete requirements (or import `.txt`/`.md`); run AI analysis (ambiguities, missing information, contradictions, unclear rules, missing acceptance criteria, edge cases, missing preconditions, questions, assumptions, improved wording, Given/When/Then criteria); generate test cases. Results are organised in tabs — **Analysis · Improved spec · Test cases** — with item counts; `[TBD: …]` markers are highlighted and the suggestion can be copied or applied to the requirement (opens the editor pre-filled) |
| **Test Suite** (`/tests`) | Review generated cases: expand, edit, approve, reject, delete, add manual cases; filter by requirement/type/priority/status; export **CSV** and **JSON** |
| **Traceability** (`/traceability`) | Requirements Traceability Matrix, coverage %, gaps (requirements without approved cases); status-coloured test-case links open the case in the Test Suite |

- Generated cases are always stored as **“Needs review”** (draft); only the user approves them.
- Regenerating replaces only unreviewed generated cases — approved, rejected and manual ones are kept.
- **Coverage** = requirements with ≥ 1 *approved* test case ÷ all requirements (rejected cases never count).
- Each test case has: ID, title, description, type (positive, negative, boundary, edge case, validation,
  access control, error handling, business logic), priority, preconditions, steps, expected result, test data,
  linked requirement, status, source (AI / Demo / Manual) and an “edited by user” flag.
- **Stale detection:** if a requirement's title or text changes after analysis/generation, a warning
  (“Requirement modified since last analysis — Re-analyse recommended”) appears, outdated cases are marked,
  and the outdated analysis is no longer used for generation.
- The header badge opens a **provider status** dialog (provider, model, endpoint host, whether a key is configured —
  never the key itself).
- All data persists in a local SQLite file.

## Technology

Next.js 16 (App Router, route handlers) · React 19 · TypeScript · Tailwind CSS 4 · SQLite via Node's built-in
`node:sqlite` · zod · Anthropic TypeScript SDK (structured outputs) / any OpenAI-compatible endpoint · Vitest · Playwright.

See [docs/architecture.md](docs/architecture.md) for details.

## Requirements

- **Node.js 22.13+ (tested on 24.14)** — needed for `node:sqlite`. Node prints an “SQLite is an experimental
  feature” warning; this is expected.
- npm

## Install and run

```bash
npm install
cp .env.example .env            # optional — without a key the app runs in demo mode
npm run dev                      # http://localhost:3000
```

Production build: `npm run build && npm start`.

## Configuring the AI provider

RTTA calls the LLM **from the server only**; keys are never exposed to the browser.
Your Claude Pro subscription (used for Claude Code) does **not** give API access — the app needs its own API key.

| Option | `.env` (or `.env.local`) |
|---|---|
| Anthropic Claude | `ANTHROPIC_API_KEY=...` (model defaults to `claude-opus-5-5`; override with `AI_MODEL`) |
| OpenAI | `AI_PROVIDER=openai-compatible`, `OPENAI_API_KEY=...`, `AI_MODEL=<model id>` |
| Groq (profile) | `AI_PROFILE=groq`, `OPENAI_API_KEY=...` → analyst/generator `openai/gpt-oss-120b`, verifier `qwen/qwen3.8-27b` |
| Google Gemini / OpenRouter | as OpenAI plus `OPENAI_BASE_URL` of their OpenAI-compatible endpoint and `AI_MODEL_VERIFIER=<different model>` |
| Local Ollama (free, offline) | `AI_PROFILE=ollama` (after `ollama pull qwen2.5:7b-instruct` and `ollama pull llama3.1:8b`) — configured and unit-tested, not yet run against a real server |

The verifier must be a different model than the generator (`AI_MODEL_VERIFIER`); RTTA refuses to generate otherwise.

The active provider and model are shown in the header. Restart the server after changing the env file.
AI responses and tool arguments are validated against zod schemas; malformed analysis output is retried once;
a temporarily overloaded provider (HTTP 5xx) is retried once; rate limits are handled by waiting for `Retry-After`
(agent: up to 3 retries, ≤ 60 s each) and by pacing from the provider's `x-ratelimit-*` headers; timeouts,
quota/rate limits, authentication and provider errors produce clear messages. `AI_MAX_TOKENS` sets the output budget for
OpenAI-compatible providers (default 16384 — reasoning models need it).

### Demo mode

Without configuration RTTA uses a **rule-based demo generator**: it parses the user-story template
(actor / goal / benefit), applies keyword rules for a few common domains (password reset, time windows,
order cancellation, file upload, signed-in actors, search, numeric limits) and inserts `[TBD: …]` next to vague
wording; other requirements get generic output.
It is **not AI**: everything it produces is labelled “Demo · not AI” in the UI, stored with `source = demo`
and exported as such. In demo mode the same agent loop and tools run with a scripted generator and a rule-based
verifier that only detects duplicate titles (keyword heuristics flag obvious non-requirements and prompt injection). It exists so the full workflow can be shown offline. Force it with `AI_PROVIDER=demo`.

## Tests

```bash
npm test            # Vitest: unit + integration (in-memory SQLite, mocked AI providers)
npm run test:e2e    # production build + Playwright end-to-end tests in demo mode
npm run scenario          # offline end-to-end scenario via src/index.ts: requirement → analysis → agent → verified drafts → coverage
npm run eval:demo         # offline: benchmark + refusal set through the agent with the demo provider (not AI) → evals/report.md
npm run eval:budget-stop  # offline: same with AGENT_MAX_STEPS=2 — every run stops on the step budget
npm run eval:live         # real model from .env (needs approval; uses the API key; EVAL_PAUSE_MS defaults to 30000)
                          # live runs write one JSON line per model call to docs/traces/
npm run evals:export      # rebuild evals/queries.jsonl (course-format reference set) from the benchmark files
npm run calibrate   # verifier vs. the author's labels (refuses to run until evals/calibration-labels.jsonl is filled)
npm run lint
npm run typecheck
```

Playwright uses the system **Microsoft Edge** by default (`channel: "msedge"`). To use Playwright's own
Chromium instead: `npx playwright install chromium` and `PW_CHANNEL=chromium npm run test:e2e`.
Results are documented in [docs/TESTING.md](docs/TESTING.md).

## Project structure

```
app/                 pages (landing, (app)/workspace, (app)/tests, (app)/traceability) and api/ route handlers
components/          UI primitives, app shell, workspace and test-suite components
src/                 index.ts (end-to-end entry), models.ts (model registry by role), cost.ts (tokens/cost),
                     domain schemas, db + repository, services, coverage, export,
                     ai/ (prompts, providers, validation, chat + tool calling, tracing),
                     agent/ (loop, tools, verifier, demo model)
tests/               unit/, integration/, e2e/, eval/ (quality benchmark + runners)
evals/               queries.jsonl (reference set), run.ts (runner), report.md, refusal set, calibration cases/labels, κ
data/                sample/ (synthetic requirements to import), README.md (source, licence); rtta.db is not committed
scripts/             calibration set, trace stats, DOCX/diagram/screenshot builders
docs/                architecture.md, decisions, specs/, results, limits, cost, autonomy-log, coursework (Ukrainian, zapyska.pdf),
                     traces/, screenshots, template
planning/            product requirements, architecture, implementation plan, research notes
```

## Scope and limitations

- Single-user local application: **no authentication** or multi-user access control (out of scope for the MVP).
- PDF import is not supported (plain text / Markdown only).
- SQLite file storage is meant for local use; serverless hosting (e.g. Vercel) would need an external database.
- AI output quality depends on the configured model and must be reviewed by a human — which the workflow enforces.
  In the live evaluation the model still added unstated business rules in some suggestions (see docs/TESTING.md).

## Coursework

Ukrainian documentation following the university template: [docs/COURSEWORK.md](docs/COURSEWORK.md).

Rebuild the Word document and figures (Python 3 with `python-docx` and `Pillow`; the template is opened read-only):

```bash
python scripts/diagrams.py <tmp>/diagrams.html && node scripts/render-diagrams.mjs <tmp>/diagrams.html docs/diagrams
python scripts/build-docx.py . "docs/Курсова_робота_RTTA_Данилюк.docx"
node scripts/trace-stats.mjs docs/traces/*.jsonl     # token/latency figures used in docs/cost.md
```
