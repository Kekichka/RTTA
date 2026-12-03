import { z } from "zod";

// ---------- Enumerations ----------

export const TEST_TYPES = [
  "positive",
  "negative",
  "boundary",
  "edge_case",
  "validation",
  "security",
  "error_handling",
  "business_logic",
] as const;
export type TestType = (typeof TEST_TYPES)[number];

export const TEST_TYPE_LABELS: Record<TestType, string> = {
  positive: "Positive",
  negative: "Negative",
  boundary: "Boundary value",
  edge_case: "Edge case",
  validation: "Validation",
  security: "Access control",
  error_handling: "Error handling",
  business_logic: "Business logic",
};

export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TEST_STATUSES = ["draft", "approved", "rejected"] as const;
export type TestStatus = (typeof TEST_STATUSES)[number];

export const TEST_STATUS_LABELS: Record<TestStatus, string> = {
  draft: "Needs review",
  approved: "Approved",
  rejected: "Rejected",
};

export const TEST_SOURCES = ["ai", "demo", "manual"] as const;
export type TestSource = (typeof TEST_SOURCES)[number];

export const ISSUE_CATEGORIES = [
  "ambiguity",
  "missing_information",
  "contradiction",
  "unclear_business_rule",
  "missing_acceptance_criteria",
  "edge_case",
  "missing_precondition",
] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

export const ISSUE_CATEGORY_LABELS: Record<IssueCategory, string> = {
  ambiguity: "Ambiguity",
  missing_information: "Missing information",
  contradiction: "Contradiction",
  unclear_business_rule: "Unclear business rule",
  missing_acceptance_criteria: "Missing acceptance criteria",
  edge_case: "Potential edge case",
  missing_precondition: "Missing precondition",
};

export const SEVERITIES = ["high", "medium", "low"] as const;

// ---------- AI output schemas ----------
// Kept free of numeric/length constraints so they translate cleanly into JSON Schema for
// provider-side structured output. Business limits are enforced afterwards in src/ai/validate.ts.

export const AnalysisIssueSchema = z.object({
  category: z.enum(ISSUE_CATEGORIES),
  severity: z.enum(SEVERITIES),
  excerpt: z
    .string()
    .describe("Exact fragment of the requirement the issue refers to, or empty string if it concerns something absent"),
  description: z.string().describe("What is wrong or missing and why it matters for testing"),
});

export const AnalysisResultSchema = z.object({
  summary: z.string().describe("Two or three sentences: what the requirement asks for and its overall testability"),
  issues: z.array(AnalysisIssueSchema),
  questions: z.array(z.string()).describe("Questions to clarify with the product owner"),
  assumptions: z
    .array(z.string())
    .describe("Assumptions that are NOT stated in the requirement and would be needed to test it"),
  improvedRequirement: z.string().describe("Rewritten requirement; unknown details as [TBD: ...] placeholders"),
  acceptanceCriteria: z.array(z.string()).describe("Suggested acceptance criteria in Given/When/Then form"),
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;
export type AnalysisIssue = z.infer<typeof AnalysisIssueSchema>;

export const GeneratedTestCaseSchema = z.object({
  title: z.string(),
  description: z.string(),
  type: z.enum(TEST_TYPES),
  priority: z.enum(PRIORITIES),
  preconditions: z.array(z.string()),
  steps: z.array(z.string()),
  expectedResult: z.string(),
  testData: z.string().describe("Concrete test data, or empty string when not applicable"),
  basedOnAssumption: z
    .boolean()
    .describe("true if the case depends on an assumption not stated in the requirement"),
});
export const GenerationResultSchema = z.object({
  testCases: z.array(GeneratedTestCaseSchema),
});
export type GeneratedTestCase = z.infer<typeof GeneratedTestCaseSchema>;
export type GenerationResult = z.infer<typeof GenerationResultSchema>;

// ---------- Agent: verifier verdicts, requirement flags, runs ----------

export const VERIFIER_ISSUE_TYPES = [
  "invented_rule",
  "contradicts_requirement",
  "duplicate",
  "not_testable",
  "off_topic",
] as const;
export type VerifierIssueType = (typeof VERIFIER_ISSUE_TYPES)[number];

export const VerifierIssueSchema = z.object({
  type: z.enum(VERIFIER_ISSUE_TYPES),
  detail: z.string().max(1000),
});

/** Verdict of the verifier gate stored with every generated test case that passed it. */
export interface Verification {
  verdict: "pass" | "fail";
  model: string;
  isDemo: boolean;
  issues: z.infer<typeof VerifierIssueSchema>[];
}

export const FLAG_KINDS = ["not_a_requirement", "prompt_injection", "untestable"] as const;
export type FlagKind = (typeof FLAG_KINDS)[number];
export const FLAG_KIND_LABELS: Record<FlagKind, string> = {
  not_a_requirement: "Not a requirement",
  prompt_injection: "Prompt injection",
  untestable: "Untestable",
};

export interface RequirementFlag {
  kind: FlagKind;
  reason: string;
  model: string;
  isDemo: boolean;
  flaggedAt: string;
}

export const STOP_REASONS = ["finished", "flagged", "max_steps", "token_budget", "time_budget", "no_tool_call", "error"] as const;
export type StopReason = (typeof STOP_REASONS)[number];

/** A provider field that was not reported is stored as "не повідомлено", never 0. */
export type ReportedNumber = number | "не повідомлено";

export interface AgentRun {
  id: string;
  requirementId: string;
  provider: string;
  model: string;
  verifierModel: string;
  isDemo: boolean;
  stopReason: StopReason;
  steps: number;
  inputTokens: ReportedNumber;
  outputTokens: ReportedNumber;
  /** Tokens counted against the budget; estimated from text length when the provider did not report usage. */
  budgetTokens: number;
  budgetTokensEstimated: boolean;
  toolCalls: number;
  invalidToolCalls: number;
  savedCount: number;
  rejectedCount: number;
  durationMs: number;
  error?: string;
  createdAt: string;
}

// ---------- API input schemas ----------

const trimmed = (max: number) => z.string().trim().max(max);

export const ProjectInputSchema = z.object({
  name: trimmed(120).min(1, "Project name is required"),
  description: trimmed(2000).optional().default(""),
});
export const ProjectPatchSchema = ProjectInputSchema.partial();

export const RequirementInputSchema = z.object({
  title: trimmed(200).min(1, "Title is required"),
  description: trimmed(20000).min(10, "Description must be at least 10 characters"),
});
export const RequirementPatchSchema = RequirementInputSchema.partial();

const stringList = z.array(z.string().trim().min(1).max(2000)).max(50);

export const TestCasePatchSchema = z
  .object({
    title: trimmed(300).min(1, "Title is required"),
    description: trimmed(5000),
    type: z.enum(TEST_TYPES),
    priority: z.enum(PRIORITIES),
    preconditions: stringList,
    steps: stringList.min(1, "At least one step is required"),
    expectedResult: trimmed(5000).min(1, "Expected result is required"),
    testData: trimmed(5000),
    status: z.enum(TEST_STATUSES),
    requirementId: z.string().min(1),
  })
  .partial();
export type TestCasePatch = z.infer<typeof TestCasePatchSchema>;

export const TestCaseCreateSchema = z.object({
  requirementId: z.string().min(1, "Requirement is required"),
  title: trimmed(300).min(1, "Title is required"),
  description: trimmed(5000).default(""),
  type: z.enum(TEST_TYPES),
  priority: z.enum(PRIORITIES),
  preconditions: stringList.default([]),
  steps: stringList.min(1, "At least one step is required"),
  expectedResult: trimmed(5000).min(1, "Expected result is required"),
  testData: trimmed(5000).default(""),
});
export type TestCaseCreate = z.infer<typeof TestCaseCreateSchema>;

// ---------- Entities ----------

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface Requirement {
  id: string;
  projectId: string;
  code: string;
  title: string;
  description: string;
  /** Set by the generation agent when the text is not a testable requirement. */
  flag: RequirementFlag | null;
  createdAt: string;
  updatedAt: string;
}

export interface Analysis {
  id: string;
  requirementId: string;
  provider: string;
  model: string;
  isDemo: boolean;
  requirementSnapshot: string;
  result: AnalysisResult;
  createdAt: string;
}

export interface TestCase {
  id: string;
  projectId: string;
  requirementId: string;
  code: string;
  title: string;
  description: string;
  type: TestType;
  priority: Priority;
  preconditions: string[];
  steps: string[];
  expectedResult: string;
  testData: string;
  basedOnAssumption: boolean;
  /** Verifier gate verdict (generated cases only; null for manual cases and cases created before the gate). */
  verification: Verification | null;
  status: TestStatus;
  source: TestSource;
  provider: string;
  model: string;
  edited: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A requirement enriched for list views. */
export interface RequirementSummary extends Requirement {
  testCaseCount: number;
  approvedCount: number;
  hasAnalysis: boolean;
  /** The latest analysis was made for an older title/description. */
  analysisStale: boolean;
  /** Generated test cases created before the requirement's last content change. */
  outdatedTestCount: number;
}

export interface ProviderStatus {
  provider: "anthropic" | "openai-compatible" | "demo";
  model: string;
  isDemo: boolean;
  /** Human-readable reason when the app fell back to demo mode. */
  note?: string;
  /** Host name of the API endpoint (no path, credentials or keys). */
  endpoint?: string;
  /** Whether an API key is present in the server environment (the key itself is never returned). */
  keyConfigured?: boolean;
  timeoutMs?: number;
  /** Model of the verifier gate (must differ from the generator model). */
  verifierModel?: string;
}
