import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inferProfile, modelForRole } from "@/lib/ai/models";
import { AnthropicProvider } from "@/lib/ai/providers/anthropic";
import { OpenAICompatibleProvider } from "@/lib/ai/providers/openai-compatible";
import { onTrace, withTraceContext, type CallTrace } from "@/lib/ai/trace";
import { NOT_REPORTED, fromAnthropicUsage, fromOpenAIUsage } from "@/lib/ai/usage";
import { validAnalysis } from "../fixtures";

const req = { code: "REQ-007", title: "Password reset", description: "As a registered user, I want to reset my password." };

describe("token usage parsing", () => {
  it("reads OpenAI-style usage and marks missing cache data as not reported (never 0)", () => {
    const groqLike = fromOpenAIUsage({ prompt_tokens: 1200, completion_tokens: 300, total_tokens: 1500 });
    expect(groqLike).toEqual({ inputTokens: 1200, outputTokens: 300, cachedInputTokens: NOT_REPORTED, uncachedInputTokens: NOT_REPORTED, reasoningTokens: NOT_REPORTED });
    const openai = fromOpenAIUsage({ prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 800 }, completion_tokens_details: { reasoning_tokens: 20 } });
    expect(openai).toMatchObject({ cachedInputTokens: 800, uncachedInputTokens: 200, reasoningTokens: 20 });
    expect(fromOpenAIUsage(undefined).inputTokens).toBe(NOT_REPORTED);
  });

  it("adds Anthropic cache reads/writes to the input total", () => {
    const u = fromAnthropicUsage({ input_tokens: 100, output_tokens: 40, cache_read_input_tokens: 900, cache_creation_input_tokens: 50 });
    expect(u).toMatchObject({ inputTokens: 1050, cachedInputTokens: 900, uncachedInputTokens: 150, outputTokens: 40 });
    expect(fromAnthropicUsage({ input_tokens: 100, output_tokens: 40, cache_read_input_tokens: null, cache_creation_input_tokens: null }))
      .toMatchObject({ inputTokens: 100, cachedInputTokens: NOT_REPORTED, uncachedInputTokens: NOT_REPORTED });
  });
});

describe("per-call tracing", () => {
  const traces: CallTrace[] = [];
  let off: () => void = () => {};
  afterEach(() => { off(); traces.length = 0; delete process.env.RTTA_TRACE_FILE; });

  const ok = () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(validAnalysis) }, finish_reason: "stop" }], usage: { prompt_tokens: 900, completion_tokens: 210 } }), { status: 200 });

  it("records tokens, latency, status and context for each OpenAI-compatible attempt", async () => {
    off = onTrace((t) => traces.push(t));
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValueOnce(ok());
    const p = new OpenAICompatibleProvider("key", "model-x", "https://example.test/v1", 5000, fetchMock as unknown as typeof fetch, 0);
    await withTraceContext({ runId: "run-1", requirementCode: "REQ-007", role: "analyst" }, () => p.analyze(req));
    expect(traces).toHaveLength(2);
    expect(traces[0]).toMatchObject({ status: "provider_error", attempt: 1, inputTokens: NOT_REPORTED, runId: "run-1", role: "analyst" });
    expect(traces[1]).toMatchObject({ status: "ok", attempt: 2, operation: "analyze", model: "model-x", inputTokens: 900, outputTokens: 210, cachedInputTokens: NOT_REPORTED, costUsd: NOT_REPORTED, finishReason: "stop" });
    expect(traces[1].latencyMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(traces)).not.toContain("key");
  });

  it("records Anthropic usage", async () => {
    off = onTrace((t) => traces.push(t));
    const parse = async () => ({ stop_reason: "end_turn", parsed_output: validAnalysis, usage: { input_tokens: 500, output_tokens: 120, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });
    await new AnthropicProvider("k", "claude-opus-5-5", 1000, { beta: { messages: { parse } } } as unknown as Anthropic).analyze(req);
    expect(traces[0]).toMatchObject({ provider: "anthropic", status: "ok", inputTokens: 500, outputTokens: 120, cachedInputTokens: 0 });
  });

  it("appends JSON lines to RTTA_TRACE_FILE", async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rtta-trace-")), "run.jsonl");
    process.env.RTTA_TRACE_FILE = file;
    const p = new OpenAICompatibleProvider("key", "model-x", "https://example.test/v1", 5000, (async () => ok()) as unknown as typeof fetch, 0);
    await p.analyze(req);
    await p.analyze(req);
    const lines = fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ inputTokens: 900, cachedInputTokens: "не повідомлено" });
  });
});

describe("model registry", () => {
  it("infers the profile from the existing configuration", () => {
    expect(inferProfile({})).toBe("demo");
    expect(inferProfile({ AI_PROVIDER: "openai-compatible", OPENAI_BASE_URL: "https://api.groq.com/openai/v1" })).toBe("groq");
    expect(inferProfile({ OPENAI_BASE_URL: "http://localhost:11434/v1" })).toBe("ollama");
    expect(inferProfile({ ANTHROPIC_API_KEY: "k" })).toBe("anthropic");
    expect(inferProfile({ AI_PROFILE: "ollama", ANTHROPIC_API_KEY: "k" })).toBe("ollama");
  });

  it("assigns a different verifier model than the generator in every model profile", () => {
    for (const profile of ["groq", "ollama", "anthropic"]) {
      const env = { AI_PROFILE: profile };
      expect(modelForRole("verifier", env).model).not.toBe(modelForRole("generator", env).model);
    }
    const env = { AI_PROFILE: "groq", AI_MODEL: "openai/gpt-oss-20b", AI_MODEL_VERIFIER: "qwen/qwen3.8-27b" };
    expect(modelForRole("generator", env).model).toBe("openai/gpt-oss-20b");
    expect(modelForRole("verifier", env).model).toBe("qwen/qwen3.8-27b");
    expect(modelForRole("analyst", { AI_PROFILE: "ollama" })).toMatchObject({ baseUrl: "http://localhost:11434/v1", provider: "openai-compatible" });
  });
});
