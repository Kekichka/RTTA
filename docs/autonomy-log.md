# Autonomy log

How the coding agent (Claude Code, model Claude Opus 5.5) worked on RTTA, extracted **only from real session
transcripts** stored by Claude Code on the author's machine. Nothing here is reconstructed from memory or estimated.

## Source and method

- Transcript: one Claude Code session, `396ddfe6-9051-468e-9ebc-9a7a155d033d` (local JSONL file, ~52 MB, kept
  outside the repository). It covers 2026-12-02 11:29 UTC onwards; the conversation was compacted several times,
  but the JSONL keeps every message.
- The three earliest commits (`7ab5d7e` init, `fbbcffc` landing, `7f2afed` icon, 2026-09-07) predate this
  transcript; no transcript exists for them, so they are **not logged**.
- Each row below is one user prompt and the agent work until the next prompt. Counts were computed with a script
  over the JSONL: `tool_use` blocks of assistant messages, deduplicated by id; "tool errors" are `tool_result`
  blocks with `is_error: true` (failed commands, failed edits, permission denials). Times are UTC
  (commits are shown in local time, UTC+2).
- "Intervention" = the user changed the plan, stopped the agent, or the harness denied an action.

## Sessions

| # | Start → end of agent work (UTC) | User prompt (summary) | Tool calls | Tool errors | Outcome |
|---|---|---|---|---|---|
| 1 | 12-02 11:29 → 12:10 | Master project prompt: build RTTA from the existing landing page (analysis, generation, review, traceability, export, tests, docs) | 122 (Bash 55, Write 38, Read 8, Edit 5, WebSearch 6, WebFetch 3, other 7) | 1 | MVP implemented, tests and docs written (committed in #2) |
| 2 | 12:56 → 13:00 | Check `.gitignore`, commit to `feature/rtta-mvp`, do not push | 6 | 0 | Commit `875aa27` |
| 3 | 13:03 → 13:04 | Remove an empty `.env.local` | 2 | 0 | File removed after checking all values were empty |
| 4 | 13:05 → 13:32 | **Intervention:** "Hold off on the live Gemini check" — fix UI, workflow and demo-mode issues first | 89 | 2 | UI/workflow fixes; Gemini check attempted at the end |
| 5 | 13:34 → 13:42 | Live Gemini evaluation with `gemini-3.7-flash` | 1 | 0 | Provider errors (503/429/timeouts); no results |
| 6 | 14:08 → 14:34 | User switched `.env` to Groq; run the live evaluation | 64 | 1 | Live runs 1 and 2 (`docs/evaluation/live-groq-run*.md`); prompt v2; 2 background tasks |
| 7 | 14:38 → 14:41 | Restore `next-env.d.ts`, verify ignores, commit | 2 | 0 | Commit `da383eb` |
| 8 | 14:42 → 14:51 | Generate the coursework `.docx` from `COURSEWORK.md` on the department template | 57 | 2 | DOCX generated (not committed); **1 action denied by the auto-mode permission classifier** (a diagram-rendering script) |
| 9 | 20:36 → 20:40 | Audit the repository against the course requirements, **no edits** | 5 | 0 | Audit report, prioritised plan |
| 10 | 20:41 → 22:05 | Implement components ①②⑤, specs before code, tracing, CI, `AGENTS.md`; pause for labels and live runs | 113 (Bash 80, Write 25, Edit 3, other 5) | 1 | Commits `9521da2`, `25d41cd`, `0f7701d`, `18c63d9`; stopped for the author's labels |
| 11 | 22:26 → 22:58 | Author's 30 labels done; approve refusal set and live runs; check env and UI first, then eval, calibration, docs; pause before committing | 66 (Bash 53, Read 6, Edit 5, other 2) | 1 | Env check (names/lengths only); E2E test for run summary + flag banner; screenshots; live run 3; calibration; `httpStatus`/`errorDetail` added to traces; run 4 started; 2 background tasks |
| 12 | 23:00 → 23:01 | Check run 4; find root causes (HTTP status, unparseable verifier replies) | 6 | 0 | 413 / OTPM 429 identified; org-id redaction added for future traces |
| 13 | 23:03 → 23:16 (rows written at 23:16; work continued) | **Intervention:** additionally redact `org_…` ids in existing traces; finish docs, DOCX, checks; pause before committing | 77 at 23:16 (Edit 34, Bash 32, Read 8, Write 3) | 0 | Run 4 finished (daily token limit hit); traces redacted (8 lines, `errorDetail` only); results/limits/cost docs; coursework + diagrams updated |

## Final summary

| Metric | Rows 1–10 | Rows 11–13 (to 23:16) | Total |
|---|---|---|---|
| User prompts | 10 | 3 | 13 |
| Background-task notifications | 2 | 3 | 5 |
| Agent tool calls | 461 | 149 | 610 |
| Tool errors | 7 (6 failed commands/edits fixed by the agent, 1 permission-classifier denial) | 1 | 8 |
| Explicit user interventions that changed the plan | 2 (#4 "hold off", #9 "audit only, do not edit") | 1 (#13 redact existing traces) | 3 |
| Commits made by the agent | 6 (all on `feature/rtta-mvp`) | 0 (paused for the author's review) | 6 |
| Pushes | 0 | 0 | 0 |
| Live model runs (with the author's approval) | runs 1–2 (single-call) | run 3, calibration, run 4 | — |

Tool calls made after 23:16 (DOCX build, final checks) are not counted here; the log is not edited afterwards
from memory.
