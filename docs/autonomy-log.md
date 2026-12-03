# Autonomy log

How the coding agent (Claude Code, model Claude Opus 5.5) worked on RTTA, extracted **only from real session
transcripts** stored by Claude Code on the author's machine. Nothing here is reconstructed from memory or estimated.

## Source and method

- Transcript: one Claude Code session, `396ddfe6-9051-468e-9ebc-9a7a155d033d` (local JSONL file, ~70 MB, kept
  outside the repository). It covers 2026-12-02 11:29 UTC to 2026-12-03; the conversation was compacted several
  times, but the JSONL keeps every message.
- The three earliest commits (`7ab5d7e` init, `fbbcffc` landing, `7f2afed` icon, 2026-09-07) predate this
  transcript; no transcript exists for them, so they are **not logged**.
- Each row below is one prompt of the author and the agent work until the next prompt. Counts were computed with a
  script over the JSONL: `tool_use` blocks of assistant messages, deduplicated by id; "tool errors" are
  `tool_result` blocks with `is_error: true` (failed commands, failed edits, permission denials). Times are UTC
  (commits are shown in local time, UTC+2).
- Most prompts were pasted into the session by the author (the transcript marks them as pasted text); the quotes in
  "Author's input" are copied from the transcript and shortened with "…", never reworded.
- "Intervention" = the author changed the plan, stopped the agent, set a decision the agent could not take, or the
  harness denied an action.
- Rows 1–12 were first written on 2026-12-02; on 2026-12-03 the script was re-run over the whole transcript, row 13
  was completed (it had been written while that work was still running) and rows 14–18 were added.

## Sessions

| # | Start → end of agent work (UTC) | Author's prompt (summary) | Tool calls | Tool errors | Outcome |
|---|---|---|---|---|---|
| 1 | 12-02 11:29 → 12:07 | Master project prompt: build RTTA from the existing landing page (analysis, generation, review, traceability, export, tests, docs) | 122 (Bash 55, Write 38, Read 8, WebSearch 6, Edit 5, other 10) | 1 | MVP implemented, tests and docs written (committed in #2) |
| 2 | 12:56 → 12:57 | Check `.gitignore`, commit to `feature/rtta-mvp`, do not push; author will add the API key personally | 6 | 0 | Commit `875aa27` |
| 3 | 13:03 → 13:04 | Remove an empty `.env.local` | 2 | 0 | File removed after checking all values were empty |
| 4 | 13:05 → 13:29 | **Intervention:** "Hold off on the live Gemini check" — 5 UI/workflow/demo issues found by the author first | 89 (Bash 61, Read 15, Edit 5, Write 4, other 4) | 2 | UI/workflow fixes; Gemini check attempted at the end |
| 5 | 13:34 → 13:39 | Live Gemini evaluation with `gemini-3.7-flash`; stop if it overloads | 1 | 0 | Provider errors (503/429/timeouts); no results |
| 6 | 14:08 → 14:31 | Author switched `.env` to Groq; run the live evaluation | 64 | 1 | Live runs 1 and 2 (`docs/evaluation/live-groq-run*.md`); prompt v2; 2 background tasks |
| 7 | 14:38 → 14:38 | Restore `next-env.d.ts`, verify ignores, commit | 2 | 0 | Commit `da383eb` |
| 8 | 14:42 → 14:51 | Generate the coursework `.docx` from `COURSEWORK.md` on the department template | 57 | 2 | DOCX generated (not committed); **1 action denied by the auto-mode permission classifier** (a diagram-rendering script) |
| 9 | 20:36 → 20:37 | **Intervention:** audit the repository against the course requirements, **no edits** | 5 | 0 | Audit report, prioritised plan |
| 10 | 20:41 → 21:10 | Author's 4 decisions (components, no lab reuse, success targets, live Groq runs); specs before code | 113 (Bash 80, Write 25, Edit 3, Read 3, other 2) | 1 | Commits `9521da2`, `25d41cd`, `0f7701d`, `18c63d9`; stopped for the author's labels |
| 11 | 22:26 → 22:51 | Author's 30 labels done; approve refusal set and live runs; check env and UI first; pause before committing | 66 (Bash 53, Read 6, Edit 5, other 2) | 1 | Env check (names/lengths only); E2E test for run summary + flag banner; live run 3; calibration; `httpStatus`/`errorDetail` in traces; run 4 started; 2 background tasks |
| 12 | 23:00 → 23:01 | Check run 4; find root causes (HTTP status, unparseable verifier replies) | 6 | 0 | 413 / OTPM 429 identified; org-id redaction added for future traces |
| 13 | 23:03 → 23:23 | **Intervention:** additionally redact `org_…` ids in existing traces; finish docs, DOCX, checks; pause before committing | 104 (Bash 46, Edit 36, Read 16, Write 4, other 2) | 4 | Run 4 finished (daily token limit hit); traces redacted (8 lines, `errorDetail` only); results/limits/cost docs; coursework, diagrams and DOCX updated; 1 background notification |
| 14 | 23:25 → 23:27 | Copy DOCX/diagram scripts into `scripts/`, stage, commit, do not push | 8 | 0 | Commit `8d930f7` |
| 15 | 23:32 → 23:35 | Final verification audit (git/env, secrets, lint, tests, E2E, doc numbers, DOCX) | 7 | 1 | All checks passed; report only |
| 16 | 12-03 09:14 → 09:19 | Author pasted the course page: "make sure the project meets the criteria here" | 32 (Bash 26, Write 3, Edit 2, other 1) | 0 | Budget-stop run, `evals/queries.jsonl`, baseline table, README task section; Word lock file found and ignored |
| 17 | 09:22 → 09:29 | "shorten the documentation … to approx 20 pages leaving the most important" | 33 (Bash 20, Read 6, PowerShell 5, Write 2) | 2 | Coursework cut from 57 to 22 pages; outdated §3.5 corrected; DOCX not written because the file was open in Word |
| 18 | 10:20 → (this commit) | Push permission; move `lib/` → `src/`, rename architecture doc, `data/sample/`, course file names; more of the author's input in this log; rebuild DOCX, commit | see note | see note | `src/` layout, `evals/run.ts` + `report.md`, `data/sample/`, this log, commit and first push |

Row 18 is still running while this file is written; its counts are not filled in so that the log is not edited
afterwards from memory. They can be recomputed with the same script from the transcript.

## Author's input and decisions

What the author decided or corrected, quoted from the prompts. The agent did not take any of these decisions itself.

| # | Author's words (excerpt) | What it changed |
|---|---|---|
| 1 | "I want a genuinely working, visually polished, relatively simple application. Do not overengineer it…" · "If the reference website is unavailable … Do not pretend you accessed something you could not access." | Scope: 3–4 screens, no enterprise features; honesty rule for unverified sources |
| 2 | "I will add my API key directly into `.env` myself (do not ask me to paste it in chat)." · "we still need to fix a few UI/logic issues I spotted in the app" | Keys never pass through the agent; agent paused for the author's fix list |
| 4 | "Hold off on the live Gemini check for one step — let's fix these UI, workflow, and Demo Mode issues first" — then 5 issues found by the author: the dotted line across the Gaps heading, vertical clutter (→ tabs), stale analysis after editing a requirement, clickable `[TBD]`/stepper/TC badges/provider badge, generic demo output | Every item implemented as specified (stale-analysis banner text is the author's wording) |
| 5 | "If `gemini-3.7-flash` also hits 503 overload, stop and tell me before trying another model." | Agent stopped after the provider errors instead of switching models |
| 6 | "I switched `.env` to Groq … verify real AI analysis & test generation in the app UI" | Provider choice (Groq) made by the author |
| 8 | "strictly following `docs/university-template/Шаблон курсової роботи.docx` (never modify the template file itself)" · "without inventing any unconfirmed numbers, signatures, dates, or document codes" · "Do NOT commit yet" | Template opened read-only; unknown title-page facts left as `[УТОЧНИТИ]` |
| 9 | "**Do NOT edit any files, create fake logs/specs, or invent numbers** — … give me an honest gap report." | Audit only; no edits in that session |
| 10 | "Approved — implement ①, ②, and ⑤ … so removing any one breaks the flow." · "No lab modules were reused in RTTA" · "scenario recall ≥ 80% … refusal/flag accuracy 100% … 0 unflagged invented rules" · "check Groq's `/models` endpoint … before picking the verifier model" · "Write `docs/specs/…` and commit the spec(s) **before** committing their implementation code." · "Never fabricate past entries or metrics." | The three components, the success targets, the verifier model check, the spec-first commit order and this log's sourcing rule are the author's decisions |
| 11 | "I've finished filling in all 30 human labels in `evals/calibration-labels.jsonl`, and I approve `evals/refusal-benchmark.ts` and the live free-tier Groq runs." · "Check my `.env` variable names (without printing keys)" | Human labels entered by the author only; refusal set and live free-tier runs approved by the author |
| 12 | "Honestly report all measured numbers" | Unfavourable numbers (κ 0.249, missed target) kept in the docs |
| 13 | "redacting `org_...` account IDs to `org_[redacted]` … without altering any metrics, timestamps, tokens, or status codes" | The only edit ever made to committed traces, done on the author's instruction |
| 14 | "Commit everything to `feature/rtta-mvp` … (do not push to GitHub yet)" | Commit made, push withheld |
| 15 | "Give me a brief pass/fail status report for each item." | Report only |
| 16 | "make sure the project meets the criteria here" (with the course page) | Gap list; items needing the author (push, Ollama, layout) were asked, not done |
| 17 | "shorten the documentation … to approx 20 pages leaving the most important" | Agent chose what to cut; every measured result kept; Word file left untouched because the author had it open |
| 18 | "You have my permission to push `feature/rtta-mvp` to GitHub" · "Move/refactor code from `lib/` to `src/`" · "Rename `docs/ARCHITECTURE.md` to lowercase" · "Create the `data/sample/` folder" · "also make sure theres more of my input in autonomy log" | First push (author's explicit permission); layout change; this section |

### Where the author corrected or stopped the agent

- #4 — the author found five UI/logic problems by using the app that the agent's tests had not caught.
- #5 — the author set a stop condition for provider failures.
- #9 — the author forbade edits during the audit, so the gap report came before any change.
- #10 — the author required checking the provider's live model list before choosing the verifier.
- #13 — the author extended the redaction from new traces to the already written ones.
- #8 (harness) — one diagram-rendering command was denied by the permission classifier; the agent used another way.

## Final summary

| Metric | Rows 1–10 | Rows 11–17 | Total (rows 1–17) |
|---|---|---|---|
| Author's prompts | 10 | 7 | 17 (+ row 18 in progress) |
| Background-task notifications | 2 | 3 | 5 |
| Agent tool calls | 461 | 256 | 717 |
| Tool errors | 7 (6 failed commands/edits fixed by the agent, 1 permission-classifier denial) | 8 (failed commands/edits, fixed by the agent) | 15 |
| Author's interventions that changed the plan | 3 (#4, #5, #9) and 4 decisions in #10 | 1 (#13) | 4 + the decisions above |
| Commits made by the agent | 6 | 1 (`8d930f7`) | 7 (+ the commit of row 18) |
| Pushes | 0 | 0 | 0 before row 18 (first push in row 18, with permission) |
| Live model runs (with the author's approval) | runs 1–2 (single-call) | run 3, calibration, run 4 | — |
| Delegated to the agent | code, tests, docs drafts, eval runs, DOCX builds | | |
| Rejected / redirected by the author | live check deferred (#4), audit without edits (#9), no push until #18 | | |
| Corrected by the author | 5 UI issues (#4), verifier model check (#10), trace redaction (#13) | | |
