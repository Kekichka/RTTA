import { describe, expect, it } from "vitest";
import { AIError } from "@/src/ai/errors";
import { resolveAgentModels } from "@/src/agent";
import { DemoVerifier, LLMVerifier, parseVerdicts } from "@/src/agent/verifier";
import { scriptedModel, validCase } from "../fixtures";

const requirement = { code: "REQ-001", title: "Password reset", description: "As a user I want to reset my password." };
const text = (o: unknown) => ({ text: JSON.stringify(o), toolCalls: [], usage: { inputTokens: 10, outputTokens: 5, cachedInputTokens: "не повідомлено" as const, uncachedInputTokens: "не повідомлено" as const, reasoningTokens: "не повідомлено" as const }, finishReason: "stop" });

describe("verifier (component 5)", () => {
  it("parses one verdict per case and fails any case with issues (fail-closed)", () => {
    const v = parseVerdicts(
      { verdicts: [{ index: 1, verdict: "pass", issues: [{ type: "invented_rule", detail: "x" }] }, { index: 0, verdict: "pass", issues: [] }] },
      2, "m", false,
    );
    expect(v.map((x) => x.verdict)).toEqual(["pass", "fail"]);
    expect(() => parseVerdicts({ verdicts: [{ index: 0, verdict: "pass" }] }, 2, "m", false)).toThrow(AIError);
    expect(() => parseVerdicts({ verdicts: [{ index: 0, verdict: "pass" }, { index: 0, verdict: "pass" }] }, 2, "m", false)).toThrow(
      expect.objectContaining({ code: "invalid_response", detail: expect.stringMatching(/repeated/) }),
    );
    expect(() => parseVerdicts({ verdicts: [{ index: 0, verdict: "maybe" }] }, 1, "m", false)).toThrow(AIError);
  });

  it("runs in an isolated, single-message conversation containing only the requirement and the cases", async () => {
    const chat = scriptedModel(() => text({ verdicts: [{ index: 0, verdict: "pass", issues: [] }] }), "verifier-model");
    const verdicts = await new LLMVerifier(chat).verify({ requirement, cases: [validCase("Valid reset")] });
    expect(verdicts[0]).toEqual({ verdict: "pass", model: "verifier-model", isDemo: false, issues: [] });
    const req = chat.requests[0];
    expect(req.messages).toHaveLength(1);
    expect(req.tools).toBeUndefined();
    expect(req.json).toBe(true);
    expect(req.operation).toBe("verify");
    expect(req.messages[0].content).toContain('<requirement id="REQ-001">');
    expect(req.messages[0].content).toContain("Valid reset");
    expect(req.messages[0].content).not.toMatch(/analysis|assumptions|get_requirement/i);
  });

  it("retries once on invalid output, then fails", async () => {
    let n = 0;
    const flaky = scriptedModel(() => (++n === 1 ? { ...text({}), text: "not json" } : text({ verdicts: [{ index: 0, verdict: "fail", issues: [{ type: "duplicate", detail: "d" }] }] })));
    expect((await new LLMVerifier(flaky).verify({ requirement, cases: [validCase("A")] }))[0].verdict).toBe("fail");
    const broken = scriptedModel(() => ({ ...text({}), text: "still not json" }));
    await expect(new LLMVerifier(broken).verify({ requirement, cases: [validCase("A")] })).rejects.toMatchObject({ code: "invalid_response" });
    expect(broken.requests).toHaveLength(2);
  });

  it("demo verifier (rule-based, not AI) only rejects duplicates", async () => {
    const v = await new DemoVerifier().verify({ cases: [validCase("A"), validCase("a "), validCase("B")] });
    expect(v.map((x) => x.verdict)).toEqual(["pass", "fail", "pass"]);
    expect(v.every((x) => x.isDemo)).toBe(true);
  });

  it("requires a verifier model different from the generator", () => {
    const groq = { OPENAI_API_KEY: "k", OPENAI_BASE_URL: "https://api.groq.com/openai/v1" };
    const models = resolveAgentModels(groq);
    expect(models.generator.model).toBe("openai/gpt-oss-120b");
    expect(models.verifier.model).toBe("qwen/qwen3.8-27b");
    expect(() => resolveAgentModels({ ...groq, AI_MODEL_VERIFIER: "openai/gpt-oss-120b" })).toThrow(/different model/);
    expect(() => resolveAgentModels({ OPENAI_API_KEY: "k", AI_MODEL: "gpt-x" })).toThrow(/verifier model/i);
    expect(resolveAgentModels({}).verifier.isDemo).toBe(true);
  });

  it("supports the local Ollama profile without an API key", () => {
    const models = resolveAgentModels({ AI_PROFILE: "ollama" });
    expect(models.generator).toMatchObject({ provider: "openai-compatible", model: "qwen2.5:7b-instruct", isDemo: false });
    expect(models.verifier.model).toBe("llama3.1:8b");
  });
});
