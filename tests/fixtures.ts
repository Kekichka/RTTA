import type { AnalysisResult, GeneratedTestCase } from "@/lib/domain";
import type { AIProvider } from "@/lib/ai/types";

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
    generate: async () => [validCase("Valid reset"), { ...validCase("Unknown email"), type: "negative" }],
    ...overrides,
  };
}
