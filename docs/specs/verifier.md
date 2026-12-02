# Spec: Verifier subagent on a different model (component ⑤)

Status: approved for implementation · 2026-12-02 · Related: [tool-calling.md](tool-calling.md), [agent-loop.md](agent-loop.md)

## Goal

Generated test cases are saved only after an independent check by a **different model** that sees only the
requirement and the candidate cases. It targets RTTA's main observed weakness — cases and wording that add
business rules the requirement does not state — plus duplicates and contradictions.

## Design

- `lib/agent/verifier.ts` — `verifyCases({ requirement, cases }) → { verdicts[], model }`.
  - **Context isolation:** a fresh conversation with its own system prompt; input is only the requirement
    (code, title, text) and the candidate cases. It never sees the generator's conversation, tool results or
    the analysis.
  - **Different model:** the verifier model comes from the registry role `verifier` and must differ from the
    generator model (configuration error otherwise; the demo profile uses a labelled rule-based verifier).
    Cloud profile: generator `openai/gpt-oss-120b`, verifier `qwen/qwen3.8-27b` (different model family,
    separate Groq rate-limit bucket). Local profile: `qwen2.5:7b-instruct` / `llama3.1:8b`.
  - Output (JSON, zod-validated, one retry): per case `{ index, verdict: "pass" | "fail", issues: [{ type, detail }] }`
    with issue types `invented_rule`, `contradicts_requirement`, `duplicate`, `not_testable`, `off_topic`.
  - **Rule:** a case may depend on something the requirement does not state only if it is declared
    (`basedOnAssumption: true` and the assumption is written in the description or preconditions). An undeclared
    unstated rule is `invented_rule` → `fail`.
- **Gate** (inside `save_test_cases`): `fail` cases are not saved and are returned to the generator with the
  issues; `pass` cases are saved with the verdict (`test_cases.verification`: verdict, verifier model, issues).
  **Fail closed:** if the verifier errors or returns invalid output twice, nothing from that call is saved and
  the tool returns an error.
- **Calibration:** `evals/calibration-cases.jsonl` — 30 real generated cases (from the saved live outputs) with
  their requirement, unlabeled. The user labels them (`evals/calibration-labels.jsonl`: pass/fail + invented
  rule yes/no). `npm run calibrate` runs the verifier on the same cases and reports agreement, Cohen's κ and the
  confusion matrix.

## Measurable targets

- **0 unflagged invented rules pass the gate**: on the calibration set, every case the human labels as
  containing an invented rule is `fail` by the verifier (recall on `invented_rule` = 100 %).
- Agreement and Cohen's κ with the human labels are reported (no κ target is set before calibration).
- Gate rejection rate per eval run is reported.

## Non-goals

- The verifier does not rewrite cases and does not replace human review (saved cases stay "Needs review").
- No multi-judge voting.

## Acceptance criteria

1. Unit tests: verifier input contains only requirement + cases; `fail` cases are not saved and are returned as
   rejected with issues; verifier errors → nothing saved, tool error; same generator/verifier model → config error.
2. Integration test: generate with a scripted generator and a scripted verifier rejecting one case → only the
   passing cases exist, each with its stored verdict; the UI shows the verifier verdict.
3. Removing the verifier breaks the flow: `save_test_cases` cannot save without a verifier verdict.
4. Calibration script computes agreement/κ from the user's labels and refuses to run with missing labels.

## Risks

- Verifier too strict (rejects valid cases) or too lenient → measured by calibration; prompt adjusted only with
  the calibration result documented.
- Extra latency and tokens per save → traced (`role: "verifier"`), reported in `docs/cost.md`.
- Same-family bias → different model family in the cloud profile.
