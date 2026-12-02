import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { resolveProvider } from "@/lib/ai";
import { AIError } from "@/lib/ai/errors";
import { AnthropicProvider } from "@/lib/ai/providers/anthropic";
import { DemoProvider, demoAnalysis, demoTestCases } from "@/lib/ai/providers/demo";
import { OpenAICompatibleProvider } from "@/lib/ai/providers/openai-compatible";
import { validAnalysis, validCase } from "../fixtures";

const req = { code: "REQ-001", title: "Password reset", description: "As a registered user, I want to reset my password." };

const completion = (content: string | null, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop", ...extra }] }), { status: 200 });

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AIError);
    return (e as AIError).code;
  }
  throw new Error("expected rejection");
}

describe("resolveProvider (configuration)", () => {
  it("falls back to clearly-flagged demo mode without keys", () => {
    const { provider, note } = resolveProvider({});
    expect(provider.isDemo).toBe(true);
    expect(note).toMatch(/No AI provider/);
  });

  it("auto-selects Anthropic when its key is present, with the default model", () => {
    const { provider } = resolveProvider({ ANTHROPIC_API_KEY: "k" });
    expect(provider).toBeInstanceOf(AnthropicProvider);
    expect(provider.model).toBe("claude-opus-5-5");
  });

  it("uses an OpenAI-compatible provider only when a model is set", () => {
    expect(resolveProvider({ OPENAI_API_KEY: "k" }).provider.isDemo).toBe(true);
    const { provider } = resolveProvider({ OPENAI_API_KEY: "k", AI_MODEL: "m" });
    expect(provider).toBeInstanceOf(OpenAICompatibleProvider);
  });

  it("explains misconfiguration instead of failing silently", () => {
    expect(resolveProvider({ AI_PROVIDER: "anthropic" }).note).toMatch(/ANTHROPIC_API_KEY/);
    expect(resolveProvider({ AI_PROVIDER: "foo" }).note).toMatch(/Unknown/);
    expect(resolveProvider({ AI_PROVIDER: "demo", ANTHROPIC_API_KEY: "k" }).provider.isDemo).toBe(true);
  });
});

describe("OpenAICompatibleProvider", () => {
  const make = (fetchImpl: typeof fetch, timeout = 5000) => new OpenAICompatibleProvider("key", "model-x", "https://example.test/v1/", timeout, fetchImpl);

  it("sends a JSON-mode request with the key server-side and validates the result", async () => {
    const fetchMock = vi.fn(async () => completion(JSON.stringify(validAnalysis)));
    const result = await make(fetchMock as unknown as typeof fetch).analyze(req);
    expect(result.issues).toHaveLength(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer key");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("model-x");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[1].content).toContain("<requirement id=\"REQ-001\">");
  });

  it("accepts fenced JSON for generation", async () => {
    const f = async () => completion("```json\n" + JSON.stringify({ testCases: [validCase("A")] }) + "\n```");
    expect(await make(f as unknown as typeof fetch).generate(req, null)).toHaveLength(1);
  });

  it("maps malformed and schema-invalid output to invalid_response", async () => {
    expect(await codeOf(make((async () => completion("not json")) as unknown as typeof fetch).analyze(req))).toBe("invalid_response");
    expect(await codeOf(make((async () => completion('{"testCases":[{"title":1}]}')) as unknown as typeof fetch).generate(req, null))).toBe("invalid_response");
    expect(await codeOf(make((async () => completion(null)) as unknown as typeof fetch).analyze(req))).toBe("invalid_response");
    expect(await codeOf(make((async () => completion("{}", { finish_reason: "length" })) as unknown as typeof fetch).analyze(req))).toBe("invalid_response");
  });

  it("maps HTTP errors to auth / rate limit / provider errors", async () => {
    const status = (s: number) => (async () => new Response("err", { status: s })) as unknown as typeof fetch;
    expect(await codeOf(make(status(401)).analyze(req))).toBe("auth");
    expect(await codeOf(make(status(429)).analyze(req))).toBe("rate_limited");
    expect(await codeOf(make(status(500)).analyze(req))).toBe("provider_error");
  });

  it("maps network failures and timeouts", async () => {
    const down = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    expect(await codeOf(make(down).analyze(req))).toBe("provider_error");
    const slow = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)))) as unknown as typeof fetch;
    expect(await codeOf(make(slow, 50).analyze(req))).toBe("timeout");
  });

  it("maps refusals", async () => {
    const f = async () => completion(null, { message: { content: null, refusal: "no" } });
    expect(await codeOf(make(f as unknown as typeof fetch).analyze(req))).toBe("refused");
  });
});

describe("AnthropicProvider", () => {
  const withParse = (parse: (...a: unknown[]) => unknown) =>
    new AnthropicProvider("k", "claude-opus-5-5", 1000, { beta: { messages: { parse } } } as unknown as Anthropic);

  it("requests structured output with refusal fallbacks and validates parsed_output", async () => {
    const parse = vi.fn<(params: unknown) => Promise<unknown>>(async () => ({ stop_reason: "end_turn", parsed_output: validAnalysis }));
    const r = await withParse(parse).analyze(req);
    expect(r.summary).toBe(validAnalysis.summary);
    const params = parse.mock.calls[0][0] as unknown as Record<string, unknown>;
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.fallbacks).toBe("default");
    expect((params.output_config as { format: unknown }).format).toBeDefined();
  });

  it("handles refusal, truncation and missing output", async () => {
    expect(await codeOf(withParse(async () => ({ stop_reason: "refusal", stop_details: {} })).analyze(req))).toBe("refused");
    expect(await codeOf(withParse(async () => ({ stop_reason: "max_tokens", parsed_output: null })).analyze(req))).toBe("invalid_response");
    expect(await codeOf(withParse(async () => ({ stop_reason: "end_turn", parsed_output: null })).generate(req, null))).toBe("invalid_response");
  });

  it("maps SDK errors to user-facing AI errors", async () => {
    const throwing = (err: unknown) => withParse(async () => { throw err; });
    expect(await codeOf(throwing(new Anthropic.AuthenticationError(401, undefined, "bad key", new Headers())).analyze(req))).toBe("auth");
    expect(await codeOf(throwing(new Anthropic.RateLimitError(429, undefined, "slow down", new Headers())).analyze(req))).toBe("rate_limited");
    expect(await codeOf(throwing(new Anthropic.APIConnectionTimeoutError()).analyze(req))).toBe("timeout");
    expect(await codeOf(throwing(new Anthropic.InternalServerError(500, undefined, "boom", new Headers())).analyze(req))).toBe("provider_error");
  });
});

describe("Demo provider (rule-based, not AI)", () => {
  it("is flagged as demo", () => {
    const p = new DemoProvider();
    expect(p.isDemo).toBe(true);
    expect(p.model).toBe("rule-based-demo");
  });

  it("flags vague wording, missing numbers and missing acceptance criteria", () => {
    const r = demoAnalysis({ code: "REQ-1", title: "Search", description: "Search should be fast and user-friendly." });
    const cats = r.issues.map((i) => i.category);
    expect(cats).toContain("ambiguity");
    expect(r.issues.map((i) => i.excerpt)).toEqual(expect.arrayContaining(["fast", "user-friendly"]));
    expect(cats).toContain("missing_information");
    expect(cats).toContain("missing_acceptance_criteria");
    expect(r.summary).toMatch(/demo/i);
  });

  it("adds a boundary case only when the requirement contains numbers", () => {
    expect(demoTestCases(req).some((c) => c.type === "boundary")).toBe(false);
    expect(demoTestCases({ ...req, description: "Cancel within 30 minutes" }).some((c) => c.type === "boundary")).toBe(true);
  });
});
