# Spec: Custom agent loop (component ②)

Status: approved for implementation · 2026-12-02 · Related: [tool-calling.md](tool-calling.md), [verifier.md](verifier.md)

## Goal

Test generation runs as an agent loop written from scratch (no agent framework): the generator model is called
repeatedly with the conversation and tool results until it finishes, flags the requirement, or a budget is hit.
Budgets are enforced in code and the stop reason is visible to the user and in traces.

## Design

- `lib/agent/loop.ts` — `runAgent({ model, system, task, tools, budget, signal })`:
  1. Before every step: stop if `steps ≥ maxSteps`, `tokens ≥ maxTokens` or `elapsed ≥ maxMs`.
  2. One step = one `ChatModel.chat` call; usage is added to the budget (reported total, or a length-based
     estimate when the provider does not report usage — marked as estimated).
  3. Tool calls of the step are executed in order; results (or tool errors) are appended to the conversation.
  4. A terminal tool (`finish`, `flag_requirement`) ends the run. A reply without tool calls gets one corrective
     message; a second one ends the run with `no_tool_call`.
- Stop reasons: `finished`, `flagged`, `max_steps`, `token_budget`, `time_budget`, `no_tool_call`, `error`.
- Defaults (env-overridable `AGENT_MAX_STEPS`, `AGENT_MAX_TOKENS`, `AGENT_MAX_MS`): 8 steps, 60 000 tokens,
  300 000 ms. Cases saved before a budget stop are kept (they already passed the verifier).
- Every step runs inside a trace context (`runId`, `role: "generator"`, `step`), so `docs/traces/*.jsonl` shows
  tokens and latency per step.
- Rate limits (Groq free tier, 8 000 tokens/min per model): the OpenAI-compatible adapter reads
  `x-ratelimit-remaining-tokens` / `x-ratelimit-reset-tokens` and waits before a call that would exceed the
  remaining budget, and on HTTP 429 waits for `Retry-After` (up to 3 retries, ≤ 60 s each) while the loop's time
  budget allows.
- Each run is stored in `agent_runs` (requirement, stop reason, steps, tokens, tool-call counts, timestamps) and
  returned by the generate endpoint; the Workspace shows the last run's stop reason.

## Measurable targets

- Steps and tokens per requirement reported in the eval (median and max); target: median ≤ 6 steps.
- 100 % of runs end with a defined stop reason; 0 runs exceed `maxSteps` or `maxTokens` by more than one step.

## Non-goals

- No planning/reflection sub-loops, memory across runs, or parallel agents.
- No streaming of intermediate steps to the UI.

## Acceptance criteria

1. Unit tests with a scripted model: stops exactly at `maxSteps` (`max_steps`), at the token budget
   (`token_budget`), at the time budget (`time_budget`), on `finish`, on `flag_requirement`, and after two
   replies without tool calls (`no_tool_call`).
2. Tool errors do not end the run; the model receives them and the next step happens.
3. The generate endpoint returns `{ run: { stopReason, steps, tokens } }` and stores the run; budget stops are
   not reported as success in the UI.
4. Removing the loop (single call) breaks generation: `save_test_cases` is only reachable through the loop.

## Risks

- Long runs on free-tier rate limits → pacing + time budget; the UI shows a progress state, and the stop reason.
- Token growth with conversation length → compact tool results; token budget.
- A weak model loops on the same error → step budget.
