import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnthropicChatModel, OpenAIChatModel, parseDuration, resetRateStateForTests, toAnthropicMessages, type ChatMessage } from "@/src/ai/chat";
import { toolSpecs } from "@/src/agent/tools";
import { onTrace, type CallTrace } from "@/src/ai/trace";

vi.spyOn(console, "warn").mockImplementation(() => {});
afterEach(() => resetRateStateForTests());

const conversation: ChatMessage[] = [
  { role: "user", content: "Design tests for REQ-001" },
  { role: "assistant", content: "", toolCalls: [{ id: "call_1", name: "get_requirement", arguments: "{}" }] },
  { role: "tool", toolCallId: "call_1", name: "get_requirement", content: '{"code":"REQ-001"}' },
];

const toolReply = (headers: Record<string, string> = {}) =>
  new Response(
    JSON.stringify({
      choices: [{ message: { content: null, tool_calls: [{ id: "call_2", type: "function", function: { name: "finish", arguments: '{"summary":"x"}' } }] }, finish_reason: "tool_calls" }],
      usage: { prompt_tokens: 700, completion_tokens: 40 },
    }),
    { status: 200, headers },
  );

describe("OpenAIChatModel (tool calling)", () => {
  const make = (fetchImpl: unknown, sleep = vi.fn(async () => {})) =>
    Object.assign(new OpenAIChatModel({ apiKey: "key", model: "m", baseUrl: "https://example.test/v1", fetchImpl: fetchImpl as typeof fetch, sleep, retryDelayMs: 0 }), { sleep });

  it("sends tool schemas and the conversation in OpenAI format and parses tool calls", async () => {
    const fetchMock = vi.fn(async () => toolReply());
    const res = await make(fetchMock).chat({ system: "sys", messages: conversation, tools: toolSpecs(), operation: "agent_step" });
    expect(res.toolCalls).toEqual([{ id: "call_2", name: "finish", arguments: '{"summary":"x"}' }]);
    expect(res.usage).toMatchObject({ inputTokens: 700, outputTokens: 40, cachedInputTokens: "не повідомлено" });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.tool_choice).toBe("auto");
    expect(body.tools[0]).toMatchObject({ type: "function", function: { name: "get_requirement" } });
    expect(body.response_format).toBeUndefined();
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user", "assistant", "tool"]);
    expect(body.messages[2].tool_calls[0]).toEqual({ id: "call_1", type: "function", function: { name: "get_requirement", arguments: "{}" } });
    expect(body.messages[3]).toEqual({ role: "tool", tool_call_id: "call_1", content: '{"code":"REQ-001"}' });
  });

  it("traces the HTTP status and a redacted error excerpt of failed attempts", async () => {
    const traces: CallTrace[] = [];
    const off = onTrace((t) => traces.push(t));
    const body = '{"error":{"message":"Request too large for model in organization `org_01abcdefghij`; key gsk_ABCDEFGHIJKLMNOPQRSTUV","code":"rate_limit_exceeded"}}';
    const m = make(vi.fn(async () => new Response(body, { status: 413 })));
    await expect(m.chat({ system: "s", messages: conversation, operation: "agent_step" })).rejects.toMatchObject({ code: "provider_error" });
    await make(vi.fn(async () => toolReply())).chat({ system: "s", messages: conversation, operation: "agent_step" });
    off();
    expect(traces[0]).toMatchObject({ status: "provider_error", httpStatus: 413 });
    expect(traces[0].errorDetail).toContain("HTTP 413: ");
    expect(traces[0].errorDetail).toContain("Request too large");
    expect(traces[0].errorDetail).not.toContain("gsk_ABCDEFGH");
    expect(traces[0].errorDetail).not.toContain("org_01abcdefghij");
    expect(traces[1].status).toBe("ok");
    expect(traces[1]).not.toHaveProperty("errorDetail");
  });

  it("uses JSON mode when asked and no tools are given", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }] }), { status: 200 }));
    await make(fetchMock).chat({ system: "s", messages: [{ role: "user", content: "u" }], json: true, operation: "verify" });
    expect(JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).response_format).toEqual({ type: "json_object" });
  });

  it("waits for Retry-After on HTTP 429, up to 3 retries", async () => {
    const limited = () => new Response("rate limit", { status: 429, headers: { "retry-after": "7" } });
    const fetchMock = vi.fn().mockResolvedValueOnce(limited()).mockResolvedValueOnce(limited()).mockResolvedValueOnce(toolReply());
    const m = make(fetchMock);
    const res = await m.chat({ system: "s", messages: conversation, tools: toolSpecs(), operation: "agent_step" });
    expect(res.toolCalls).toHaveLength(1);
    expect(m.sleep).toHaveBeenCalledTimes(2);
    expect(m.sleep).toHaveBeenCalledWith(7250);

    const always = make(vi.fn(async () => limited()));
    await expect(always.chat({ system: "s", messages: conversation, operation: "agent_step" })).rejects.toMatchObject({ code: "rate_limited" });
    expect(always.sleep).toHaveBeenCalledTimes(3);
  });

  it("does not wait past the agent's deadline", async () => {
    const m = make(vi.fn(async () => new Response("rate limit", { status: 429, headers: { "retry-after": "30" } })));
    await expect(m.chat({ system: "s", messages: conversation, operation: "agent_step", deadline: Date.now() + 5_000 })).rejects.toMatchObject({ code: "rate_limited" });
    expect(m.sleep).not.toHaveBeenCalled();
  });

  it("paces the next call when x-ratelimit headers show the per-minute token budget is used up", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(toolReply({ "x-ratelimit-remaining-tokens": "120", "x-ratelimit-reset-tokens": "12.5s" })).mockResolvedValueOnce(toolReply());
    const m = make(fetchMock);
    await m.chat({ system: "s", messages: conversation, operation: "agent_step" });
    expect(m.sleep).not.toHaveBeenCalled();
    await m.chat({ system: "s", messages: conversation, operation: "agent_step" });
    expect(m.sleep).toHaveBeenCalledTimes(1);
    const wait = (m.sleep.mock.calls[0] as unknown as [number])[0];
    expect(wait).toBeGreaterThan(12_000);
    expect(wait).toBeLessThanOrEqual(12_750);
  });

  it("maps Groq tool_use_failed to a recoverable invalid_response", async () => {
    const m = make(vi.fn(async () => new Response('{"error":{"code":"tool_use_failed","failed_generation":"..."}}', { status: 400 })));
    await expect(m.chat({ system: "s", messages: conversation, operation: "agent_step" })).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("parses rate-limit durations", () => {
    expect(parseDuration("7.66s")).toBe(7660);
    expect(parseDuration("1m2.5s")).toBe(62_500);
    expect(parseDuration("120ms")).toBe(120);
    expect(parseDuration("3")).toBe(3000);
    expect(parseDuration(null)).toBeNull();
  });
});

describe("AnthropicChatModel (tool calling)", () => {
  it("converts tool calls/results to tool_use/tool_result blocks with alternating roles", () => {
    const msgs = toAnthropicMessages([...conversation, { role: "user", content: "Please continue" }]);
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(msgs[1].content).toEqual([{ type: "tool_use", id: "call_1", name: "get_requirement", input: {} }]);
    expect(msgs[2].content).toEqual([
      { type: "tool_result", tool_use_id: "call_1", content: '{"code":"REQ-001"}' },
      { type: "text", text: "Please continue" },
    ]);
  });

  it("sends tool schemas and parses tool_use blocks and usage", async () => {
    const create = vi.fn(async () => ({
      stop_reason: "tool_use",
      content: [{ type: "text", text: "Saving." }, { type: "tool_use", id: "tu_1", name: "finish", input: { summary: "x" } }],
      usage: { input_tokens: 300, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    }));
    const m = new AnthropicChatModel("k", "claude-opus-5-5", 1000, { messages: { create } } as unknown as Anthropic);
    const res = await m.chat({ system: "sys", messages: conversation, tools: toolSpecs(), operation: "agent_step" });
    expect(res).toMatchObject({ text: "Saving.", toolCalls: [{ id: "tu_1", name: "finish", arguments: '{"summary":"x"}' }], usage: { inputTokens: 300, outputTokens: 20 } });
    const params = (create.mock.calls[0] as unknown as [Record<string, unknown>])[0] as { tools: { name: string; input_schema: unknown }[] };
    expect(params.tools.map((t) => t.name)).toContain("save_test_cases");
    expect(params.tools[0].input_schema).toMatchObject({ type: "object" });
  });

  it("maps refusal and truncation", async () => {
    const m = (stop: string) => new AnthropicChatModel("k", "claude-opus-5-5", 1000, { messages: { create: async () => ({ stop_reason: stop, content: [], usage: {} }) } } as unknown as Anthropic);
    await expect(m("refusal").chat({ system: "s", messages: conversation, operation: "x" })).rejects.toMatchObject({ code: "refused" });
    await expect(m("max_tokens").chat({ system: "s", messages: conversation, operation: "x" })).rejects.toMatchObject({ code: "invalid_response" });
  });
});
