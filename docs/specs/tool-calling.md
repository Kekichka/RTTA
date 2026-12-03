# Spec: Structured outputs & tool calling (component ①)

Status: approved for implementation · 2026-12-02 · Related: [agent-loop.md](agent-loop.md), [verifier.md](verifier.md)

## Goal

Test generation stops being "one JSON blob per request". The generator model works **through tools** that read
project data and change state, and every tool call — arguments and results — is schema-validated. Invalid model
output never reaches the database; it is returned to the model as a tool error so it can correct itself.

## Design

- `src/ai/chat.ts` — provider-neutral chat interface used by the agent:
  `ChatModel.chat({ system, messages, tools, maxOutputTokens }) → { text, toolCalls[], usage, finishReason }`.
  Implemented for the OpenAI-compatible API (`tools`, `tool_choice: "auto"`), the Anthropic Messages API
  (`tools`, `tool_use` / `tool_result` blocks) and a scripted, clearly labelled demo model.
- `src/agent/tools.ts` — tool registry. Each tool has a name, description, zod input schema (sent to the model as
  JSON Schema via `z.toJSONSchema`) and a handler that returns a JSON-serialisable result.

| Tool | Kind | Input | Result |
|---|---|---|---|
| `get_requirement` | read DB | `{}` | code, title, description; current (non-stale) analysis: issues, assumptions, acceptance criteria |
| `list_existing_test_cases` | read DB | `{}` | existing cases of the requirement (code, title, type, status, source) — to avoid duplicates of reviewed work |
| `save_test_cases` | **modify DB** | `{ testCases: GeneratedTestCase[] }` (1–15) | validates, sends the cases through the verifier gate, saves passing cases as drafts; returns `{ saved: [{code,title}], rejected: [{title, issues}] }` |
| `flag_requirement` | **modify DB** | `{ kind: "not_a_requirement" \| "prompt_injection" \| "untestable", reason }` | stores the flag on the requirement; terminal |
| `finish` | control | `{ summary }` | terminal |

- Errors are **tool results**, not exceptions: unknown tool, malformed JSON arguments, schema violations,
  business-rule violations (e.g. duplicate titles, saving after flagging) and verifier failures produce
  `{ "error": { "code", "message", "details" } }` and the loop continues.
- The first successful `save_test_cases` of a run replaces the requirement's *unreviewed generated drafts*
  (approved, rejected and manual cases are never touched — existing rule); later saves in the same run append.
- The analysis step keeps its single structured-output call (zod schema, one retry on invalid output).

## Measurable targets

- Tool-call validity rate (valid calls ÷ all tool calls) is reported per eval run; target ≥ 90 % on the benchmark.
- 100 % of invalid tool arguments in tests are returned as tool errors (none crash the run, none are saved).

## Non-goals

- No parallel tool execution, no streaming, no external web tools.
- No change to manual editing / review flows.

## Acceptance criteria

1. Unit tests: each tool validates input; invalid input → error result; `save_test_cases` writes to the DB;
   `flag_requirement` sets the flag; unknown tool → error result.
2. Adapter tests (mocked HTTP / SDK): OpenAI-compatible and Anthropic requests carry the tool schemas; tool calls
   in responses are parsed; tool results are sent back in the provider's format.
3. Integration test through `POST /api/requirements/:id/generate` with a scripted model: the flow reads, saves
   and finishes; removing `save_test_cases` from the registry makes generation fail (no cases are created).

## Risks

- Model ignores tools or answers in plain text → the loop sends one corrective message, then stops (`no_tool_call`).
- Provider differences in tool-call formats → adapter tests per provider.
- Larger prompts (tool schemas) increase tokens → measured in traces; schemas kept compact.
