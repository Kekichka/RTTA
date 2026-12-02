# RTTA — Product Requirements

RTTA (Requirement-to-Test Agent) turns natural-language requirements and user stories into
structured, reviewable test cases with the help of a large language model (LLM).

Workflow: **Requirement → Analysis → Test generation → Human review → Traceability → Export**

## Users
QA engineers, testers, business analysts, students learning test design.

## Scope (MVP — 4 screens)
| Screen | Purpose |
|---|---|
| Landing (`/`) | Product introduction, workflow, features, entry to the app |
| Workspace (`/workspace`) | Projects, requirements CRUD, AI analysis, test generation |
| Test Suite (`/tests`) | Review: edit, approve, reject, delete, filter, export CSV/JSON |
| Traceability (`/traceability`) | Requirement ↔ test case matrix, coverage metrics, gaps |

## Functional requirements
- FR-1 Create, rename and delete projects; remember the active project.
- FR-2 Create, edit, delete requirements (title + description / user story) inside a project; auto IDs `REQ-001…`.
- FR-3 Import requirement text from a `.txt` / `.md` file into the form (client-side).
- FR-4 Analyse a requirement with an LLM: ambiguities, missing information, contradictions, unclear business rules,
  missing acceptance criteria, edge cases, missing preconditions, clarifying questions, assumptions,
  improved wording, suggested acceptance criteria. Persist the result.
- FR-5 Generate structured test cases (positive, negative, boundary, edge case, validation, security/access,
  error handling, business logic) with ID, title, description, type, priority, preconditions, steps, expected
  result, test data, requirement link, status. Persist as **Draft** (never auto-approved).
- FR-6 Regeneration replaces only unreviewed (Draft) AI cases of that requirement; reviewed cases are kept.
- FR-7 Edit, approve, reject, delete test cases; filter by type, priority, status, requirement.
- FR-8 Traceability matrix computed from stored links; coverage % = covered requirements / all requirements,
  where *covered* = at least one **approved** test case.
- FR-9 Export the project's test cases (respecting active filters) as CSV and JSON.
- FR-10 Show which AI provider/model is active; a clearly labelled **Demo mode** (rule-based, not AI) when no key is configured.

## Non-functional requirements
- NFR-1 API keys only on the server (env vars); never sent to the browser.
- NFR-2 AI output is validated against schemas; malformed output, timeouts and provider errors produce clear messages.
- NFR-3 Data persists across reloads/restarts (SQLite file).
- NFR-4 Responsive layout (≥ 360 px), consistent dark/emerald RTTA visual identity.
- NFR-5 Runs locally with `npm install && npm run dev`; no external services required in demo mode.

## Out of scope (documented limitations)
Authentication / multi-user, team management, payments, Jira/TestRail integrations, PDF import, test execution.
