# RTTA — Requirement-to-Test Agent

RTTA is a compact web application that uses a large language model (LLM) to **analyse software requirements**
and **turn them into structured, reviewable test cases**.

**Requirement → Analysis → Test generation → Human review → Traceability → Export**

![Workspace](docs/screenshots/02-workspace.png)

## Features

| Screen | What you can do |
|---|---|
| **Landing** (`/`) | Product overview and entry to the app |
| **Workspace** (`/workspace`) | Create projects; add, edit, delete requirements (or import `.txt`/`.md`); run AI analysis (ambiguities, missing information, contradictions, unclear rules, missing acceptance criteria, edge cases, missing preconditions, questions, assumptions, improved wording, Given/When/Then criteria); generate test cases |
| **Test Suite** (`/tests`) | Review generated cases: expand, edit, approve, reject, delete, add manual cases; filter by requirement/type/priority/status; export **CSV** and **JSON** |
| **Traceability** (`/traceability`) | Requirements Traceability Matrix, coverage %, gaps (requirements without approved cases) |

- Generated cases are always stored as **“Needs review”** (draft); only the user approves them.
- Regenerating replaces only unreviewed generated cases — approved, rejected and manual ones are kept.
- **Coverage** = requirements with ≥ 1 *approved* test case ÷ all requirements (rejected cases never count).
- Each test case has: ID, title, description, type (positive, negative, boundary, edge case, validation,
  access control, error handling, business logic), priority, preconditions, steps, expected result, test data,
  linked requirement, status, source (AI / Demo / Manual) and an “edited by user” flag.
- All data persists in a local SQLite file.

## Technology

Next.js 16 (App Router, route handlers) · React 19 · TypeScript · Tailwind CSS 4 · SQLite via Node's built-in
`node:sqlite` · zod · Anthropic TypeScript SDK (structured outputs) / any OpenAI-compatible endpoint · Vitest · Playwright.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for details.

## Requirements

- **Node.js 22.13+ (tested on 24.14)** — needed for `node:sqlite`. Node prints an “SQLite is an experimental
  feature” warning; this is expected.
- npm

## Install and run

```bash
npm install
cp .env.example .env.local      # optional — without a key the app runs in demo mode
npm run dev                      # http://localhost:3000
```

Production build: `npm run build && npm start`.

## Configuring the AI provider

RTTA calls the LLM **from the server only**; keys are never exposed to the browser.
Your Claude Pro subscription (used for Claude Code) does **not** give API access — the app needs its own API key.

| Option | `.env.local` |
|---|---|
| Anthropic Claude | `ANTHROPIC_API_KEY=...` (model defaults to `claude-opus-5-5`; override with `AI_MODEL`) |
| OpenAI | `AI_PROVIDER=openai-compatible`, `OPENAI_API_KEY=...`, `AI_MODEL=<model id>` |
| Google Gemini / Groq / OpenRouter | as above plus `OPENAI_BASE_URL` of their OpenAI-compatible endpoint |
| Local Ollama (free, offline) | `AI_PROVIDER=openai-compatible`, `OPENAI_BASE_URL=http://localhost:11434/v1`, `AI_MODEL=<pulled model>` |

The active provider and model are shown in the header. Restart the server after changing `.env.local`.
AI responses are validated against zod schemas; malformed output is retried once, and timeouts, rate limits,
authentication and provider errors produce clear messages.

### Demo mode

Without configuration RTTA uses a **rule-based demo generator** (keyword heuristics + templates).
It is **not AI**: everything it produces is labelled “Demo · not AI” in the UI, stored with `source = demo`
and exported as such. It exists so the full workflow can be shown offline. Force it with `AI_PROVIDER=demo`.

## Tests

```bash
npm test            # Vitest: unit + integration (in-memory SQLite, mocked AI providers)
npm run test:e2e    # production build + Playwright end-to-end test in demo mode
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
lib/                 domain schemas, db + repository, services, coverage, export, ai/ (prompts, providers, validation)
tests/               unit/, integration/, e2e/
docs/                architecture, testing, references, coursework (Ukrainian), screenshots, university template
planning/            product requirements, architecture, implementation plan, research notes
```

## Scope and limitations

- Single-user local application: **no authentication** or multi-user access control (out of scope for the MVP).
- PDF import is not supported (plain text / Markdown only).
- SQLite file storage is meant for local use; serverless hosting (e.g. Vercel) would need an external database.
- AI output quality depends on the configured model and must be reviewed by a human — which the workflow enforces.

## Coursework

Ukrainian documentation following the university template: [docs/COURSEWORK.md](docs/COURSEWORK.md).
