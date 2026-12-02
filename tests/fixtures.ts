import type { AnalysisResult, GeneratedTestCase, Verification } from "@/lib/domain";
import type { AIProvider } from "@/lib/ai/types";
import type { ChatModel, ChatRequest, ChatResponse, ToolCall } from "@/lib/ai/chat";
import type { AgentModels } from "@/lib/agent";
import type { Verifier } from "@/lib/agent/verifier";

export const validAnalysis: AnalysisResult = {
  summary: "The user can reset a password via email.",
  issues: [
    { category: "missing_information", severity: "high", excerpt: "", description: "Reset link lifetime is not specified." },
    { category: "ambiguity", severity: "medium", excerpt: "regain access", description: "Unclear whether sessions are revoked." },
  ],
  questions: ["How long is the reset link valid?"],
  assumptions: ["The email address is already verified."],
  improvedRequirement: "As a registered user ... [TBD: link lifetime]",
  acceptanceCriteria: ["Given a registered email, when I request a reset, then I receive a link."],
};

export const validCase = (title: string): GeneratedTestCase => ({
  title,
  description: "d",
  type: "positive",
  priority: "high",
  preconditions: ["User exists"],
  steps: ["Open page", "Submit"],
  expectedResult: "Works",
  testData: "",
  basedOnAssumption: false,
});

/** Fake provider for service / API tests (never calls a network). */
export function fakeProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    name: "anthropic",
    model: "fake-model",
    isDemo: false,
    analyze: async () => validAnalysis,
    ...overrides,
  };
}

export const defaultCases = (): GeneratedTestCase[] => [validCase("Valid reset"), { ...validCase("Unknown email"), type: "negative" }];

/** A reply with tool calls (usage reported, like OpenAI/Groq). */
export function reply(calls: [name: string, args: unknown][], tokens = 100): ChatResponse {
  return {
    text: "",
    toolCalls: calls.map(([name, args], i): ToolCall => ({ id: `c${i}`, name, arguments: typeof args === "string" ? args : JSON.stringify(args) })),
    usage: { inputTokens: tokens, outputTokens: 0, cachedInputTokens: "не повідомлено", uncachedInputTokens: "не повідомлено", reasoningTokens: "не повідомлено" },
    finishReason: "tool_calls",
  };
}

/** Scripted chat model (never calls a network). The script receives the request and the 0-based step. */
export function scriptedModel(script: (req: ChatRequest, step: number) => ChatResponse | Promise<ChatResponse>, model = "fake-generator"): ChatModel & { requests: ChatRequest[] } {
  const requests: ChatRequest[] = [];
  return {
    provider: "openai-compatible",
    model,
    isDemo: false,
    requests,
    async chat(req) {
      requests.push({ ...req, messages: [...req.messages] });
      return script(req, requests.length - 1);
    },
  };
}

/** get_requirement → save_test_cases(cases) → finish. */
export const happyGenerator = (cases: GeneratedTestCase[] = defaultCases()) =>
  scriptedModel((_req, step) =>
    step === 0 ? reply([["get_requirement", {}]]) : step === 1 ? reply([["save_test_cases", { testCases: cases }]]) : reply([["finish", { summary: "done" }]]),
  );

export function fakeVerifier(decide: (tc: GeneratedTestCase, i: number) => Verification["issues"] = () => []): Verifier & { calls: { requirement: unknown; cases: GeneratedTestCase[] }[] } {
  const calls: { requirement: unknown; cases: GeneratedTestCase[] }[] = [];
  return {
    model: "fake-verifier",
    provider: "openai-compatible",
    isDemo: false,
    calls,
    async verify(input) {
      calls.push(input);
      return input.cases.map((tc, i) => {
        const issues = decide(tc, i);
        return { verdict: issues.length ? "fail" : "pass", model: "fake-verifier", isDemo: false, issues };
      });
    },
  };
}

export const fakeAgent = (generator: ChatModel = happyGenerator(), verifier: Verifier = fakeVerifier()): AgentModels => ({ generator, verifier });
