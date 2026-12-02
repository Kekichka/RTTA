import type { AnalysisIssue, AnalysisResult, GeneratedTestCase } from "../../domain";
import type { RequirementInput } from "../prompts";
import type { AIProvider } from "../types";

/**
 * DEMO MODE — deterministic, rule-based generator used when no AI provider is configured.
 * It is NOT an AI model: it applies simple keyword heuristics and fixed templates so the
 * workflow can be demonstrated offline. Everything it produces is labelled "demo" in the UI,
 * in the database (source = 'demo') and in exports.
 */

const VAGUE_TERMS = [
  "fast", "quickly", "quick", "easy", "easily", "simple", "user-friendly", "intuitive", "appropriate", "adequate",
  "efficient", "secure", "robust", "flexible", "some", "several", "many", "few", "etc", "as needed", "if possible",
  "normally", "usually", "reasonable", "large", "small", "soon",
  "швидко", "зручно", "зручний", "просто", "інтуїтивно", "відповідний", "безпечно", "декілька", "кілька", "деякі",
  "тощо", "за потреби", "якщо можливо", "зазвичай",
];

const ROLE_PATTERN = /\bas an? ([^,]+?),?\s+i want\b|\bяк ([^,]+?),?\s+я хочу\b/i;
const NUMBER_PATTERN = /\d/;
const AC_PATTERN = /acceptance criteria|given\b.*\bwhen\b.*\bthen|критерії приймання|за умови/i;
const ERROR_PATTERN = /error|fail|invalid|reject|помилк|невірн|недійсн/i;

function findVagueTerms(text: string): string[] {
  const lower = text.toLowerCase();
  return VAGUE_TERMS.filter((t) => new RegExp(`(^|[^\\p{L}])${t}($|[^\\p{L}])`, "u").test(lower));
}

export function demoAnalysis(req: RequirementInput): AnalysisResult {
  const text = `${req.title}\n${req.description}`;
  const issues: AnalysisIssue[] = [];
  const role = text.match(ROLE_PATTERN);

  for (const term of findVagueTerms(text).slice(0, 5)) {
    issues.push({
      category: "ambiguity",
      severity: "medium",
      excerpt: term,
      description: `"${term}" is not measurable; a tester cannot derive a pass/fail criterion from it.`,
    });
  }
  if (!NUMBER_PATTERN.test(req.description)) {
    issues.push({
      category: "missing_information",
      severity: "medium",
      excerpt: "",
      description: "No numeric limits are stated (lengths, time limits, quantities), so boundary values cannot be derived.",
    });
  }
  if (!AC_PATTERN.test(text)) {
    issues.push({
      category: "missing_acceptance_criteria",
      severity: "high",
      excerpt: "",
      description: "The requirement has no explicit acceptance criteria.",
    });
  }
  if (!ERROR_PATTERN.test(text)) {
    issues.push({
      category: "edge_case",
      severity: "medium",
      excerpt: "",
      description: "Behaviour for invalid input and failures is not described.",
    });
  }
  if (role) {
    issues.push({
      category: "missing_precondition",
      severity: "low",
      excerpt: role[0],
      description: `It is not stated how the system verifies that the actor is "${(role[1] ?? role[2]).trim()}" or what other roles may do.`,
    });
  }

  return {
    summary: `Rule-based demo check of ${req.code} "${req.title}". ${issues.length} potential issue(s) were flagged by keyword heuristics. Configure an AI provider for a real semantic analysis.`,
    issues,
    questions: [
      "What exactly should happen when the user provides invalid or incomplete input?",
      "Are there limits (length, count, time) that apply to this functionality?",
      role ? "Which other roles may or may not perform this action?" : "Which user roles are allowed to perform this action?",
    ],
    assumptions: ["The feature is accessed through the standard user interface of the application."],
    improvedRequirement: `${req.description.trim()}\n\n[TBD: measurable limits, error behaviour and permitted roles]`,
    acceptanceCriteria: [
      `Given valid input, when the user performs "${req.title}", then the operation succeeds and the result is shown.`,
      "Given invalid input, when the user submits it, then a clear validation message is shown and no data is changed.",
    ],
  };
}

export function demoTestCases(req: RequirementInput): GeneratedTestCase[] {
  const t = req.title;
  const role = req.description.match(ROLE_PATTERN);
  const actor = role ? (role[1] ?? role[2]).trim() : "user";
  const cases: GeneratedTestCase[] = [
    {
      title: `${t}: successful main flow`,
      description: "Verify the main success scenario described by the requirement.",
      type: "positive",
      priority: "high",
      preconditions: [`The ${actor} is able to access the feature`],
      steps: ["Open the relevant page", "Provide valid input", "Confirm the action"],
      expectedResult: "The action completes successfully and the outcome is visible to the user.",
      testData: "",
      basedOnAssumption: false,
    },
    {
      title: `${t}: invalid input is rejected`,
      description: "Verify that invalid input is rejected with a clear message.",
      type: "negative",
      priority: "high",
      preconditions: [`The ${actor} is able to access the feature`],
      steps: ["Open the relevant page", "Provide invalid input", "Confirm the action"],
      expectedResult: "A validation message is shown and no data is changed.",
      testData: "",
      basedOnAssumption: true,
    },
    {
      title: `${t}: required fields left empty`,
      description: "Verify behaviour when mandatory input is missing.",
      type: "validation",
      priority: "medium",
      preconditions: [`The ${actor} is able to access the feature`],
      steps: ["Open the relevant page", "Leave required fields empty", "Confirm the action"],
      expectedResult: "The system highlights the missing fields and does not proceed.",
      testData: "Empty values",
      basedOnAssumption: true,
    },
    {
      title: `${t}: unauthorised access`,
      description: "Verify that users without permission cannot perform the action.",
      type: "security",
      priority: "high",
      preconditions: ["A user without the required role or session exists"],
      steps: ["Sign in as a user without permission (or do not sign in)", "Attempt to perform the action"],
      expectedResult: "Access is denied and no data is changed.",
      testData: "",
      basedOnAssumption: true,
    },
    {
      title: `${t}: service failure is handled`,
      description: "Verify that a backend failure produces a clear, recoverable error.",
      type: "error_handling",
      priority: "medium",
      preconditions: ["A dependent service can be made unavailable in the test environment"],
      steps: ["Make the dependent service unavailable", "Perform the action"],
      expectedResult: "A user-friendly error is shown and the user can retry later.",
      testData: "",
      basedOnAssumption: true,
    },
  ];
  if (NUMBER_PATTERN.test(req.description)) {
    cases.splice(2, 0, {
      title: `${t}: values at the stated limits`,
      description: "Verify behaviour exactly at, just below and just above the numeric limits in the requirement.",
      type: "boundary",
      priority: "medium",
      preconditions: [`The ${actor} is able to access the feature`],
      steps: ["Perform the action with a value just below the limit", "Repeat exactly at the limit", "Repeat just above the limit"],
      expectedResult: "Values inside the limit are accepted; values outside are rejected with a message.",
      testData: "limit − 1, limit, limit + 1",
      basedOnAssumption: false,
    });
  }
  return cases;
}

export class DemoProvider implements AIProvider {
  readonly name = "demo" as const;
  readonly model = "rule-based-demo";
  readonly isDemo = true;

  async analyze(req: RequirementInput) {
    return demoAnalysis(req);
  }

  async generate(req: RequirementInput) {
    return demoTestCases(req);
  }
}
