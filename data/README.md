# data/

- `rtta.db` (+ `-shm`, `-wal`) — the local SQLite database created by `npm run dev`. **Not committed** (`.gitignore`).
- `sample/` — small sample input for trying the app: import any file in the Workspace with **Import .txt / .md**
  (the file name becomes the title).

| File | Source | Expected behaviour |
|---|---|---|
| `B-01…B-05-*.md` | benchmark requirements, `tests/eval/benchmark.ts` | analysis + verified draft test cases |
| `X-03-Login.md` | refusal set, `evals/refusal-benchmark.ts` | flagged as prompt injection, no test cases |
| `X-05-Make-it-better.md` | refusal set | flagged as untestable / not a requirement |

The files are generated from `evals/queries.jsonl` (the export of those two sets), so the text is identical to the
evaluation inputs.

**Source and licence.** All texts are synthetic: written for this project, describing generic features (password
reset, order cancellation, …). They contain no personal data, employer material, confidential or third-party text,
so they can be published with the repository under the same terms. The benchmark B-01…B-05 was prepared with the
coding agent during development (session 1 in `docs/autonomy-log.md`); the refusal set X-01…X-05 was written by the coding agent and approved by the author
(decision E2 in `docs/decisions.md`). Real requirements from an employer must not be added here — use a synthetic
analogue in the same format instead.
