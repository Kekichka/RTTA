# RTTA — Technical Architecture

## Stack (kept from existing repo where possible)
| Layer | Choice | Reason |
|---|---|---|
| Framework | Next.js 16 (App Router) + React 19 + TypeScript | Already used by the repo; one project for UI + API route handlers |
| Styling | Tailwind CSS 4, lucide-react, framer-motion | Already used; preserves landing-page identity |
| Persistence | SQLite via Node's built-in `node:sqlite` | Zero native deps, single file, enough for a local MVP |
| Validation | zod 4 | Shared schemas for API input and AI output |
| AI | Provider abstraction: `anthropic` (official SDK, structured outputs), `openai-compatible` (OpenAI, Gemini, Groq, OpenRouter, Ollama… via REST), `demo` (rule-based, labelled) | Modular, key stays server-side |
| Tests | Vitest (unit + integration), Playwright (E2E, demo mode) | Lightweight, fits Next/TS |

## Layers
```
Browser (React client components)
   │  fetch JSON (lib/api-client.ts)
Next.js Route Handlers (app/api/**)  ── thin: parse → call service → JSON
   │
Services (lib/services.ts)  ── orchestration: analysis, generation, review rules
   ├── Repository (lib/repo.ts) ── SQL over node:sqlite (lib/db.ts, migrations)
   ├── AI layer (lib/ai/*) ── prompts, provider adapters, JSON extraction + zod validation, typed AIError
   └── Pure logic: coverage (lib/coverage.ts), export (lib/export.ts)
```

## Data model
- `projects(id, name, description, next_req_no, next_tc_no, created_at, updated_at)`
- `requirements(id, project_id→projects, code, title, description, created_at, updated_at)`
- `analyses(id, requirement_id→requirements, provider, model, is_demo, requirement_snapshot, result JSON, created_at)`
- `test_cases(id, project_id→projects, requirement_id→requirements, code, title, description, type, priority,
   preconditions JSON, steps JSON, expected_result, test_data, status[draft|approved|rejected],
   source[ai|demo|manual], provider, model, edited, created_at, updated_at)`

All FKs `ON DELETE CASCADE`. The requirement ↔ test-case relation is one-to-many (each test case traces to exactly one
requirement of the same project — enforced in the repository).

## Coverage definition
- Requirement **Covered**: ≥ 1 approved test case.
- **Pending review**: no approved, ≥ 1 draft.
- **Not covered**: no approved and no draft test cases (rejected cases do not count).
- Coverage % = round(covered / total requirements × 100); 0 when there are no requirements.

## AI configuration (env)
`AI_PROVIDER` = `anthropic` | `openai-compatible` | `demo` (auto: anthropic if `ANTHROPIC_API_KEY`, else
openai-compatible if `OPENAI_API_KEY`, else demo), `AI_MODEL`, `OPENAI_BASE_URL`, `AI_TIMEOUT_MS`.
