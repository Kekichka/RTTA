# RTTA — Architecture

This document describes the system **as implemented** on branch `feature/rtta-mvp`.

## 1. Overview

RTTA is a single Next.js 16 application. React client components render the UI; Next.js route handlers expose
a small JSON API; a service layer orchestrates the LLM and the SQLite repository. Nothing runs in the browser
that needs secrets.

```mermaid
flowchart LR
  subgraph Browser
    UI["React pages<br/>Landing · Workspace · Test Suite · Traceability"]
    AC["lib/api-client.ts"]
  end
  subgraph Server["Next.js server (Node 22.13+)"]
    RH["Route handlers<br/>app/api/**"]
    SV["Services<br/>lib/services.ts"]
    RP["Repository<br/>lib/repo.ts"]
    CV["Coverage<br/>lib/coverage.ts"]
    EX["Export<br/>lib/export.ts"]
    AI["AI layer<br/>lib/ai/*"]
    DB[("SQLite<br/>data/rtta.db")]
  end
  LLM["LLM provider<br/>Anthropic / OpenAI-compatible"]
  UI --> AC -->|fetch JSON| RH
  RH --> SV --> AI -->|HTTPS, server-side key| LLM
  SV --> RP --> DB
  RH --> RP
  RH --> CV
  RH --> EX
```

## 2. Source layout

| Path | Responsibility |
|---|---|
| `app/page.tsx` | Landing page (original design, mock content replaced by honest copy) |
| `app/(app)/layout.tsx` | App shell: header, navigation, project switcher, toasts, confirmation dialog |
| `app/(app)/workspace/page.tsx` | Requirements list/editor, analysis and generation actions, clickable workflow stepper, stale-data banner, tabs (Analysis · Improved spec · Test cases) |
| `app/(app)/tests/page.tsx` | Review screen: filters, expand/edit/approve/reject/delete, manual cases, export |
| `app/(app)/traceability/page.tsx` | RTM, coverage metrics, gaps; status-coloured test-case links to `/tests?requirementId=…&tc=…` |
| `app/api/**/route.ts` | Thin JSON endpoints (parse → call repository/service → respond) |
| `lib/domain.ts` | Enumerations, entity types, zod schemas for API input and AI output |
| `lib/db.ts` | `node:sqlite` connection, schema migrations, transactions |
| `lib/repo.ts` | All SQL; enforces ID numbering, review rules and link integrity |
| `lib/services.ts` | `analyzeRequirement`, `generateTestCases` (retry on malformed output, stale-analysis check) |
| `lib/ai/` | `prompts.ts`, `validate.ts`, `errors.ts`, `index.ts` (provider selection), `providers/{anthropic,openai-compatible,demo}.ts` |
| `lib/coverage.ts`, `lib/export.ts` | Pure functions: coverage report; CSV/JSON serialisation |
| `lib/staleness.ts` | Pure functions: requirement fingerprint, stale-analysis and outdated-test-case detection (server + UI) |
| `components/` | UI primitives (`ui.tsx`; modals render in a portal on `<body>`), branding/badges, app shell with provider-status dialog, project context, feature components (`workspace/tbd-text.tsx` renders `[TBD: …]` markers as badges) |

## 3. Data model

```mermaid
erDiagram
  PROJECTS ||--o{ REQUIREMENTS : contains
  PROJECTS ||--o{ TEST_CASES : contains
  REQUIREMENTS ||--o{ ANALYSES : "analysed by"
  REQUIREMENTS ||--o{ TEST_CASES : "traced to"
  PROJECTS {
    text id PK
    text name
    text description
    int next_req_no
    int next_tc_no
    text created_at
    text updated_at
  }
  REQUIREMENTS {
    text id PK
    text project_id FK
    text code "REQ-001, unique per project"
    text title
    text description
  }
  ANALYSES {
    text id PK
    text requirement_id FK
    text provider
    text model
    int is_demo
    text requirement_snapshot
    text result "JSON (AnalysisResult)"
    text created_at
  }
  TEST_CASES {
    text id PK
    text project_id FK
    text requirement_id FK
    text code "TC-001, unique per project"
    text title
    text type
    text priority
    text preconditions "JSON array"
    text steps "JSON array"
    text expected_result
    text test_data
    int based_on_assumption
    text status "draft|approved|rejected"
    text source "ai|demo|manual"
    text provider
    text model
    int edited
  }
```

- All foreign keys use `ON DELETE CASCADE` (`PRAGMA foreign_keys = ON`).
- IDs are UUIDs; human-readable codes come from per-project counters, so codes are never reused after deletion.
- Each test case traces to exactly one requirement of the same project (checked in `repo.updateTestCase` /
  `createManualTestCase`). The RTM is therefore a one-to-many relation.
- Analyses are append-only; the latest is shown. `requirement_snapshot` stores the fingerprint (title + description)
  the analysis was made for; `lib/staleness.ts` compares it with the current requirement. Analyses stored by the
  first version kept only the description and are treated as current while the requirement is unchanged.
- `requirements.updated_at` changes only when the title or description actually changes; generated test cases
  created before it are reported as outdated.

## 4. API

| Method & path | Purpose |
|---|---|
| `GET /api/status` | Active provider, model, demo flag, configuration note, endpoint host, `keyConfigured` (boolean), timeout — never the key |
| `GET, POST /api/projects` | List / create projects |
| `GET, PATCH, DELETE /api/projects/:id` | Read / rename / delete (cascade) |
| `GET, POST /api/projects/:id/requirements` | List (with counts, `analysisStale`, `outdatedTestCount`) / create |
| `GET, PATCH, DELETE /api/requirements/:id` | Read with latest analysis / edit / delete |
| `POST /api/requirements/:id/analyze` | Run and store analysis |
| `POST /api/requirements/:id/generate` | Generate and store draft test cases |
| `GET, POST /api/projects/:id/test-cases` | List with filters (`requirementId,type,priority,status`) / create manual case |
| `PATCH, DELETE /api/test-cases/:id` | Edit fields or status / delete |
| `GET /api/projects/:id/traceability` | Coverage report |
| `GET /api/projects/:id/export?format=csv\|json&<filters>` | File download of the stored data |

Errors are JSON `{ error, code }`: 400 validation, 404 not found, 409 conflicting link, 429/502/503/504 AI errors,
500 unexpected (logged server-side, generic message to the client).

## 5. AI integration

```mermaid
sequenceDiagram
  actor U as User
  participant W as Workspace (browser)
  participant API as /api/requirements/:id/analyze|generate
  participant S as services.ts
  participant P as Provider adapter
  participant L as LLM API
  participant DB as SQLite
  U->>W: Analyse / Generate
  W->>API: POST
  API->>S: analyzeRequirement(id) / generateTestCases(id)
  S->>DB: load requirement (+ latest analysis if text unchanged)
  S->>P: analyze(req) / generate(req, analysis)
  P->>L: system prompt + <requirement> data, structured output / JSON mode
  L-->>P: JSON
  P->>P: zod validation, cleanup (dedupe, limits)
  alt malformed output
    P-->>S: AIError(invalid_response)
    S->>P: retry once
  end
  S->>DB: save analysis / replace draft cases (transaction)
  S-->>API: result
  API-->>W: JSON (or {error, code})
  W-->>U: results labelled AI / Demo, status "Needs review"
```

- **Provider selection** (`lib/ai/index.ts`): `AI_PROVIDER` or auto-detection from available keys; otherwise the
  demo provider with an explanatory note shown in the header tooltip.
- **Anthropic adapter**: official `@anthropic-ai/sdk`, `client.beta.messages.parse` with
  `output_config.format = betaZodOutputFormat(schema)` (schema-constrained output), `effort: "medium"`,
  server-side refusal fallback for models that support it; `stop_reason` `refusal`/`max_tokens` handled; SDK error
  classes mapped to `AIError` codes.
- **OpenAI-compatible adapter**: `fetch` to `/chat/completions` with `response_format: json_object`,
  `max_completion_tokens` (`AI_MAX_TOKENS`, default 16384 — reasoning models spend part of it on hidden reasoning),
  JSON shape in the system prompt, `AbortSignal.timeout`, HTTP status mapping. One automatic retry after 2 s for
  transient HTTP 500/502/503/529, and one retry after the provider's `Retry-After` for HTTP 429 when the wait is
  ≤ 30 s. Works with OpenAI, Gemini, Groq, OpenRouter, Ollama (live-verified with Groq `openai/gpt-oss-120b`).
- **Demo provider**: deterministic keyword heuristics and templates; `isDemo = true`, stored as `source = demo`.
- **Prompt design** (`lib/ai/prompts.ts`): role + task + explicit rules: treat requirement text as data
  (prompt-injection guard), never invent business rules, list assumptions/questions separately, the improved
  wording adds no new facts and marks every unstated value or rule as `[TBD: …]`, criteria based on assumptions end
  with “(assumption)”, answer in the requirement's language, ≤ 15 distinct cases, `basedOnAssumption` only when the
  expected result depends on an unstated rule. (The last three rules were tightened after the first live run.)
- **Validation** (`lib/ai/validate.ts`): zod schemas from `lib/domain.ts`; JSON extraction tolerant to code fences;
  empty entries removed, duplicate titles and cases without steps/expected result dropped; list lengths capped;
  echoed prompt scaffolding (`<requirement …>` tags, `Title:` line) stripped from the improved wording.

## 6. Review rules and coverage

- Generated cases are inserted with `status = draft`. Only explicit user actions set `approved`/`rejected`.
- Regeneration deletes only `draft` cases with `source ∈ {ai, demo}` of that requirement, in one transaction.
- Editing content sets `edited = 1` (visible as “Edited” and exported as `editedByUser`).
- Stale data: when the requirement changes after analysis/generation the Workspace shows “Requirement modified since
  last analysis — Re-analyse recommended”, marks outdated generated cases and flags the requirement in the list; the
  service layer does not pass a stale analysis to generation.
- Coverage (`lib/coverage.ts`): *covered* ⇔ ≥ 1 approved case; *pending* ⇔ no approved, ≥ 1 draft;
  *uncovered* otherwise. `coveragePercent = round(covered / requirements × 100)`, 0 for an empty project.

## 7. Security and robustness

- Keys only in server env vars; `.env*` git-ignored; `.env.example` documents variables.
- Input validated with zod at every endpoint; SQL uses prepared statements only.
- CSV export escapes formula-leading values (`=`, `+`, `@`, `-text`) against spreadsheet injection.
- Requirement text is delimited and declared as data in prompts.
- No authentication: the app is a single-user local tool (documented limitation).

## 8. Deployment notes

`npm run build && npm start` on any Node 22.13+ host with a writable disk. Serverless platforms with an ephemeral
filesystem (e.g. Vercel) would need the repository swapped for a hosted database; the rest of the code is unchanged.
