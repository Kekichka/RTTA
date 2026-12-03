# RTTA — Implementation Plan & Progress

Branch: `feature/rtta-mvp` (nothing pushed; no commits made by the assistant without permission).

## Initial state (inspected 2026-12-02)
- Next.js 16.3.4 / React 19.2 / Tailwind 4 / framer-motion / lucide-react.
- Only `app/page.tsx`: a static, dark/emerald marketing landing page (same as https://rtta-neon.vercel.app/).
  All "analysis" was simulated with `setTimeout` and hardcoded numbers. No backend, DB, AI, tests or docs.
- `.next/` build output was committed → untracked via `git rm --cached`, `.gitignore` extended.
- University template: `docs/university-template/Шаблон курсової роботи.docx` (structure recorded in `RESEARCH.md`).

## Checklist (verified 2026-12-02)
- [x] Repository, website and DOCX template inspected
- [x] Planning documents
- [x] DB layer (`node:sqlite`, migrations) + repository
- [x] AI layer: Anthropic (structured outputs), OpenAI-compatible, labelled demo mode; prompts, zod validation, typed errors, retry
- [x] Services + 11 API route handlers
- [x] App shell, Workspace, Test Suite, Traceability UI (responsive)
- [x] Landing page cleanup (fake analysis/statistics removed, CTAs link to the app)
- [x] Export CSV / JSON (filters respected, formula-injection safe)
- [x] Vitest: 64 tests passing (unit + integration)
- [x] Playwright E2E: 3 tests passing (system Edge, demo mode)
- [x] Quality-evaluation harness (`npm run eval`) + demo baseline
- [x] README, .env.example
- [x] docs/ARCHITECTURE.md, docs/TESTING.md, docs/REFERENCES.md, docs/COURSEWORK.md (9 chapters per template)
- [x] Screenshots in docs/screenshots

## Remaining / next steps
- [x] Live evaluation with Groq `openai/gpt-oss-120b` (2 runs) + UI check; results in TESTING.md, COURSEWORK §6.4,
      `docs/evaluation/`. Gemini attempts failed (503/429/timeouts).
- [x] UI/logic fixes round: workspace tabs with counts, stale-analysis detection, `[TBD]` badges with Copy/Apply,
      clickable stepper and RTM links to the filtered Test Suite, provider status dialog, domain-aware demo mode.
- [x] Prompt v2 after manual review of run 1 (no new facts in improved wording, "(assumption)" labels);
      echoed prompt tags stripped by the validator.
- [ ] Open: `basedOnAssumption` is still set on almost every case by gpt-oss-120b; consider dropping or
      recomputing the flag.
- [ ] Optional: evaluate more models / more runs; add expert grading beyond keyword matching.
- [ ] **User/supervisor:** confirm items marked `[УТОЧНИТИ]` in COURSEWORK.md (title page, citation standard,
      caption format, AI-use declaration, listings volume).
- [ ] Generate the final .docx from the reviewed Markdown (deliberately not done yet, per instructions).
- [x] Initial commit on `feature/rtta-mvp` (875aa27); later changes awaiting review before the next commit.

## Known issues
- `node:sqlite` prints an ExperimentalWarning on Node 22/24 (harmless).
- Disk C: had ~0.5 GB free during development; Playwright's bundled Chromium download was cancelled and the
  system Edge is used instead (`PW_CHANNEL=chromium` to switch).

## Decisions
- `node:sqlite` instead of better-sqlite3/Prisma: no native build on Windows, no ORM overhead.
  It prints an "experimental" warning on Node 22/24 — acceptable for a local MVP.
- One-to-many requirement → test case link (simplest correct RTM model).
- AI-generated cases always start as `draft`; regeneration replaces only drafts.
- Demo mode is rule-based and labelled "Demo (not AI)" everywhere it appears, including exports (`source=demo`).
- PDF import skipped (unreliable without extra heavy deps); TXT/MD import supported.

## Blockers / needs from the user
- None for the MVP. Groq free tier: 8k tokens/minute → analysis and generation of one requirement must be
  ~1 minute apart; the adapter retries once after a short `Retry-After`.
