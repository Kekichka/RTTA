# RTTA — Architecture

This document describes the system **as implemented** on branch `feature/rtta-mvp`.

## 1. Overview

RTTA is a single Next.js 16 application. React client components render the UI; Next.js route handlers expose
a small JSON API; a service layer orchestrates the LLM and the SQLite repository. Nothing runs in the browser
that needs secrets. Test generation runs as an agent: a from-scratch loop (`src/agent/loop.ts`) lets the generator
model act only through validated tools (`src/agent/tools.ts`), and every save passes a verifier on a different model
(`src/agent/verifier.ts`). Node labels below are file paths; dashed red edges carry **untrusted** data (user text,
LLM output) that is validated with zod before use.

```mermaid
flowchart LR
  subgraph Browser
    UI["app/(app)/**/page.tsx"]
    AC["src/api-client.ts"]
  end
  subgraph Server["Next.js server (Node 22.13+)"]
    RH["app/api/**/route.ts<br/>(zod-validated input)"]
    SV["src/services.ts"]
    RP["src/repo.ts"]
    DB[("src/db.ts → SQLite data/rtta.db")]
    CV["src/coverage.ts"]
    EX["src/export.ts"]
    subgraph Analysis["Analysis (1 structured call)"]
      PR["src/ai/index.ts → src/ai/providers/*.ts"]
      VA["src/ai/validate.ts"]
    end
    subgraph Agent["Generation agent"]
      LP["src/agent/loop.ts<br/>budgets · stop reasons"]
      TL["src/agent/tools.ts<br/>zod tool inputs"]
      VF["src/agent/verifier.ts<br/>gate, isolated context"]
      CH["src/ai/chat.ts<br/>tool calling · rate limits"]
    end
    MR["src/models.ts<br/>roles × profiles"]
    TR["src/ai/trace.ts → data/traces/, docs/traces/"]
  end
  GEN["Generator LLM<br/>(e.g. Groq gpt-oss-120b)"]
  VER["Verifier LLM — different model<br/>(e.g. Groq qwen3.8-27b)"]
  UI --> AC -->|fetch JSON| RH
  RH --> SV
  SV --> PR --> VA
  SV --> LP --> CH
  LP -->|tool calls| TL --> RP
  TL -->|save_test_cases| VF --> CH
  CH -->|HTTPS, server-side key| GEN
  CH --> VER
  MR -.-> PR & CH
  CH & PR -.-> TR
  SV --> RP --> DB
  RH --> RP
  RH --> CV
  RH --> EX
  linkStyle 0,1,7,11,12 stroke:#d33,stroke-dasharray:5
```

Untrusted inputs and where they are checked:

| Untrusted data | Enters at | Validated by |
|---|---|---|
| Requirement / test-case text from the user | `app/api/**/route.ts` | zod schemas in `src/domain.ts`; in prompts delimited as `<requirement>` data |
| Imported files (`.txt`, `.md`, ≤ 200 KB) | `components/workspace/requirement-form.tsx` | size/extension check, then the same API validation |
| Analysis output of the LLM | `src/ai/providers/*.ts` | `src/ai/validate.ts` (zod + cleanup), one retry |
| Tool-call arguments of the generator | `src/agent/tools.ts` `executeTool` | JSON parse + zod per tool; errors returned to the model |
| Verifier output | `src/agent/verifier.ts` | zod, one verdict per case, fail-closed |
| Instructions inside requirement text (prompt injection) | generator conversation | system prompt rule + `flag_requirement(kind: "prompt_injection")`; refusal set in `evals/refusal-benchmark.ts` |


## 2. Source layout

| Path | Responsibility |
|---|---|
| `app/page.tsx` | Landing page (original design, mock content replaced by honest copy) |
| `app/(app)/layout.tsx` | App shell: header, navigation, project switcher, toasts, confirmation dialog |
| `app/(app)/workspace/page.tsx` | Requirements list/editor, analysis and generation actions, clickable workflow stepper, stale-data banner, tabs (Analysis · Improved spec · Test cases) |
| `app/(app)/tests/page.tsx` | Review screen: filters, expand/edit/approve/reject/delete, manual cases, export |
| `app/(app)/traceability/page.tsx` | RTM, coverage metrics, gaps; status-coloured test-case links to `/tests?requirementId=…&tc=…` |
| `app/api/**/route.ts` | Thin JSON endpoints (parse → call repository/service → respond) |
| `src/domain.ts` | Enumerations, entity types, zod schemas for API input and AI output |
| `src/db.ts` | `node:sqlite` connection, schema migrations, transactions |
| `src/repo.ts` | All SQL; enforces ID numbering, review rules and link integrity |
| `src/services.ts` | `analyzeRequirement` (one structured call, retry on malformed output); `generateTestCases` (runs the agent, stores the run, stale-analysis check) |
| `src/ai/` | `prompts.ts`, `validate.ts`, `errors.ts`, `index.ts` (analysis provider selection), `providers/{anthropic,openai-compatible,demo}.ts` (analysis), `chat.ts` (tool-calling chat for OpenAI-compatible + Anthropic), `trace.ts` (per-call JSONL traces) |
| `src/index.ts` | Entry point of the end-to-end scenario: `runScenario()` = create requirement → analyse → agent → coverage (`npm run scenario`) |
| `src/models.ts` | Model registry by role (analyst, generator, verifier) and profile (groq, ollama, anthropic, openai, demo) |
| `src/cost.ts` | Token accounting per call (`"не повідомлено"` instead of 0) and cost from `PRICING` |
| `src/agent/` | `loop.ts` (agent loop, budgets), `tools.ts` (tool registry), `verifier.ts` (verifier gate + labelled demo verifier), `demo-model.ts` (scripted demo generator, not AI), `index.ts` (generator/verifier from the registry) |
| `evals/`, `tests/eval/` | `queries.jsonl` (reference set export), `run.ts` (eval runner → `report.md`), refusal set, calibration cases/labels; benchmark and runners in `tests/eval/` |
| `data/sample/` | Synthetic sample requirements for import (see `data/README.md`) |
| `src/coverage.ts`, `src/export.ts` | Pure functions: coverage report; CSV/JSON serialisation |
| `src/staleness.ts` | Pure functions: requirement fingerprint, stale-analysis and outdated-test-case detection (server + UI) |
| `components/` | UI primitives (`ui.tsx`; modals render in a portal on `<body>`), branding/badges, app shell with provider-status dialog, project context, feature components (`workspace/tbd-text.tsx` renders `[TBD: …]` markers as badges) |

## 3. Data model

```mermaid
erDiagram
  PROJECTS ||--o{ REQUIREMENTS : contains
  PROJECTS ||--o{ TEST_CASES : contains
  REQUIREMENTS ||--o{ ANALYSES : "analysed by"
  REQUIREMENTS ||--o{ TEST_CASES : "traced to"
  REQUIREMENTS ||--o{ AGENT_RUNS : "generated by"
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

- Migration 2 adds `test_cases.verification` (JSON verdict of the verifier gate: verdict, model, issues),
  `requirements.flag` (JSON: kind, reason, model; cleared when the text changes or a new run starts) and
  `agent_runs (id, requirement_id, result JSON, created_at)` with stop reason, steps, tokens, tool-call and gate counts.
- All foreign keys use `ON DELETE CASCADE` (`PRAGMA foreign_keys = ON`).
- IDs are UUIDs; human-readable codes come from per-project counters, so codes are never reused after deletion.
- Each test case traces to exactly one requirement of the same project (checked in `repo.updateTestCase` /
  `createManualTestCase`). The RTM is therefore a one-to-many relation.
- Analyses are append-only; the latest is shown. `requirement_snapshot` stores the fingerprint (title + description)
  the analysis was made for; `src/staleness.ts` compares it with the current requirement. Analyses stored by the
  first version kept only the description and are treated as current while the requirement is unchanged.
- `requirements.updated_at` changes only when the title or description actually changes; generated test cases
  created before it are reported as outdated.

## 4. API

| Method & path | Purpose |
|---|---|
| `GET /api/status` | Active provider, model, verifier model, demo flag, configuration note, endpoint host, `keyConfigured` (boolean), timeout — never the key |
| `GET, POST /api/projects` | List / create projects |
| `GET, PATCH, DELETE /api/projects/:id` | Read / rename / delete (cascade) |
| `GET, POST /api/projects/:id/requirements` | List (with counts, `analysisStale`, `outdatedTestCount`) / create |
| `GET, PATCH, DELETE /api/requirements/:id` | Read with latest analysis and latest agent run / edit / delete |
| `POST /api/requirements/:id/analyze` | Run and store analysis |
| `POST /api/requirements/:id/generate` | Run the generation agent; returns `{ created, replaced, usedAnalysis, run, flag }` |
| `GET, POST /api/projects/:id/test-cases` | List with filters (`requirementId,type,priority,status`) / create manual case |
| `PATCH, DELETE /api/test-cases/:id` | Edit fields or status / delete |
| `GET /api/projects/:id/traceability` | Coverage report |
| `GET /api/projects/:id/export?format=csv\|json&<filters>` | File download of the stored data |

Errors are JSON `{ error, code }`: 400 validation, 404 not found, 409 conflicting link, 429/502/503/504 AI errors,
500 unexpected (logged server-side, generic message to the client).

## 5. AI integration

Analysis is one structured-output call (below); generation runs in the agent (§5.1).

```mermaid
sequenceDiagram
  actor U as User
  participant W as Workspace (browser)
  participant API as /api/requirements/:id/analyze
  participant S as services.ts
  participant P as Provider adapter
  participant L as LLM API
  participant DB as SQLite
  U->>W: Analyse
  W->>API: POST
  API->>S: analyzeRequirement(id)
  S->>DB: load requirement
  S->>P: analyze(req)
  P->>L: system prompt + <requirement> data, structured output / JSON mode
  L-->>P: JSON
  P->>P: zod validation, cleanup (limits, echoed prompt stripped)
  alt malformed output
    P-->>S: AIError(invalid_response)
    S->>P: retry once
  end
  S->>DB: save analysis
  S-->>API: result
  API-->>W: JSON (or {error, code})
  W-->>U: results labelled AI / Demo, status "Needs review"
```

- **Provider selection** (`src/ai/index.ts`): `AI_PROVIDER` or auto-detection from available keys; otherwise the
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
- **Prompt design** (`src/ai/prompts.ts`): role + task + explicit rules: treat requirement text as data
  (prompt-injection guard), never invent business rules, list assumptions/questions separately, the improved
  wording adds no new facts and marks every unstated value or rule as `[TBD: …]`, criteria based on assumptions end
  with “(assumption)”, answer in the requirement's language, ≤ 15 distinct cases, `basedOnAssumption` only when the
  expected result depends on an unstated rule. (The last three rules were tightened after the first live run.)
- **Validation** (`src/ai/validate.ts`): zod schemas from `src/domain.ts`; JSON extraction tolerant to code fences;
  empty entries removed, duplicate titles and cases without steps/expected result dropped; list lengths capped;
  echoed prompt scaffolding (`<requirement …>` tags, `Title:` line) stripped from the improved wording.

### 5.1 Generation agent (components ① tool calling, ② agent loop, ⑤ verifier)

Specs: [docs/specs/tool-calling.md](specs/tool-calling.md), [agent-loop.md](specs/agent-loop.md),
[verifier.md](specs/verifier.md).

```mermaid
sequenceDiagram
  participant S as src/services.ts
  participant L as src/agent/loop.ts
  participant G as Generator (src/ai/chat.ts)
  participant T as src/agent/tools.ts
  participant V as src/agent/verifier.ts (different model)
  participant DB as src/repo.ts
  S->>L: runAgent(system, task, tool specs, budget)
  loop until finish / flag / budget
    L->>G: conversation + tool schemas
    G-->>L: tool calls (untrusted JSON)
    L->>T: executeTool (JSON parse + zod)
    alt save_test_cases
      T->>V: requirement + candidate cases only
      V-->>T: verdict per case (fail-closed)
      T->>DB: save passing cases (+ verdict)
    else flag_requirement
      T->>DB: store flag
    end
    T-->>L: result or {error} → back to the model
  end
  L-->>S: stop reason, steps, tokens
  S->>DB: save agent run
```

| Component | Input contract | Output contract | Failure modes and handling |
|---|---|---|---|
| `src/agent/loop.ts` | model, system, task, tool specs, budget `{maxSteps 8, maxTokens 60 000, maxMs 300 000}` | `{ stopReason, steps, usage, budgetTokens, toolCalls, invalidToolCalls }` | budget hit → `max_steps` / `token_budget` / `time_budget`; reply without tools → one nudge, then `no_tool_call`; malformed reply → 2 recoveries, then `error`; provider error → `error` (HTTP error if nothing was saved) |
| `src/agent/tools.ts` | tool name + raw JSON arguments | JSON result or `{ error: { code, message, details } }` | `unknown_tool`, `invalid_json`, `invalid_arguments`, `too_many`, `requirement_flagged`, `already_saved`, `nothing_saved`, `verifier_failed` — never thrown to the loop |
| `src/agent/verifier.ts` | requirement + candidate cases (no analysis, no conversation) | per case `{ verdict, issues[] }`; any issue ⇒ fail | invalid output → 1 retry → error ⇒ the save fails closed; same model as generator ⇒ configuration error |
| `src/ai/chat.ts` | system, messages, tools / JSON mode, deadline | text, tool calls, usage, finish reason | 429 → wait `Retry-After` (≤ 3 retries, ≤ 60 s, not past the deadline); pacing from `x-ratelimit-*` headers; 5xx → 1 retry; Groq `tool_use_failed` → recoverable `invalid_response` |

- **Model registry** (`src/models.ts`): roles *analyst*, *generator*, *verifier* per profile — `groq` (cloud,
  IDs checked against `GET /models` on 2026-12-02), `ollama` (local, $0), `anthropic`, `openai`, `demo`; per-role env
  overrides `AI_MODEL_ANALYST`, `AI_MODEL_GENERATOR`, `AI_MODEL_VERIFIER`.
- **Tracing** (`src/ai/trace.ts`): one JSON line per model call attempt — run id, requirement, role, step, attempt,
  model, status, latency, input/cached/uncached/output/reasoning tokens, cost. Fields a provider does not report are
  `"не повідомлено"`, never 0. The app writes to `data/traces/calls.jsonl` (git-ignored); eval runs write to
  `docs/traces/`.
- **Demo profile**: the scripted generator (`src/agent/demo-model.ts`) and the rule-based verifier (duplicates only)
  use the same loop and tools; everything they produce is labelled as not AI.

## 6. Review rules and coverage

- Generated cases are inserted with `status = draft`. Only explicit user actions set `approved`/`rejected`.
- Regeneration deletes only `draft` cases with `source ∈ {ai, demo}` of that requirement, in one transaction.
- Editing content sets `edited = 1` (visible as “Edited” and exported as `editedByUser`).
- Stale data: when the requirement changes after analysis/generation the Workspace shows “Requirement modified since
  last analysis — Re-analyse recommended”, marks outdated generated cases and flags the requirement in the list; the
  service layer does not pass a stale analysis to generation.
- Coverage (`src/coverage.ts`): *covered* ⇔ ≥ 1 approved case; *pending* ⇔ no approved, ≥ 1 draft;
  *uncovered* otherwise. `coveragePercent = round(covered / requirements × 100)`, 0 for an empty project.

## 7. Security and robustness

- Keys only in server env vars; `.env*` git-ignored; `.env.example` documents variables.
- Input validated with zod at every endpoint; SQL uses prepared statements only.
- CSV export escapes formula-leading values (`=`, `+`, `@`, `-text`) against spreadsheet injection.
- Requirement text is delimited and declared as data in prompts; the generator can flag prompt injection, and its
  tool arguments are validated before anything is written. Untrusted inputs are listed in §1.
- Call traces contain ids, token counts and timing — never keys or prompt text.
- No authentication: the app is a single-user local tool (documented limitation).

## 8. Deployment notes

`npm run build && npm start` on any Node 22.13+ host with a writable disk. Serverless platforms with an ephemeral
filesystem (e.g. Vercel) would need the repository swapped for a hosted database; the rest of the code is unchanged.
