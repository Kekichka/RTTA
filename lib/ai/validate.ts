import { z } from "zod";
import {
  AnalysisResultSchema,
  GenerationResultSchema,
  type AnalysisResult,
  type GeneratedTestCase,
} from "../domain";
import { AIError } from "./errors";

export const MAX_TEST_CASES = 15;

/** Extracts the JSON object from raw model text (tolerates ```json fences and surrounding prose). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new AIError("invalid_response", `Response is not valid JSON: ${trimmed.slice(0, 200)}`);
  }
}

function formatIssues(err: z.ZodError) {
  return err.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
}

const clean = (items: string[]) => items.map((s) => s.trim()).filter(Boolean);

/**
 * Removes prompt scaffolding a model may echo back: the <requirement …> delimiter tags, the
 * "Title: …" line that the user prompt places inside them, or a first line that just repeats the title.
 */
export function stripPromptEcho(text: string, title?: string): string {
  let t = text.replace(/<\/?requirement\b[^>]*>/gi, "").trim();
  if (/^title\s*:/i.test(t) && t.includes("\n")) t = t.slice(t.indexOf("\n") + 1).trim();
  const first = t.split("\n", 1)[0].trim().replace(/[.:]$/, "");
  if (title && t.includes("\n") && first.toLowerCase() === title.trim().toLowerCase()) t = t.slice(t.indexOf("\n") + 1);
  return t.trim();
}

export function validateAnalysis(data: unknown, title?: string): AnalysisResult {
  const parsed = AnalysisResultSchema.safeParse(data);
  if (!parsed.success) throw new AIError("invalid_response", `Analysis schema mismatch: ${formatIssues(parsed.error)}`);
  const r = parsed.data;
  if (!r.summary.trim()) throw new AIError("invalid_response", "Analysis summary is empty");
  return {
    summary: r.summary.trim(),
    issues: r.issues.filter((i) => i.description.trim()).slice(0, 30),
    questions: clean(r.questions).slice(0, 20),
    assumptions: clean(r.assumptions).slice(0, 20),
    improvedRequirement: stripPromptEcho(r.improvedRequirement, title),
    acceptanceCriteria: clean(r.acceptanceCriteria).slice(0, 20),
  };
}

export function validateGeneration(data: unknown): GeneratedTestCase[] {
  const parsed = GenerationResultSchema.safeParse(data);
  if (!parsed.success) throw new AIError("invalid_response", `Test case schema mismatch: ${formatIssues(parsed.error)}`);

  const seenTitles = new Set<string>();
  const cases: GeneratedTestCase[] = [];
  for (const tc of parsed.data.testCases) {
    const title = tc.title.trim();
    const steps = clean(tc.steps);
    const key = title.toLowerCase();
    // Drop unusable or duplicate cases rather than storing them.
    if (!title || steps.length === 0 || !tc.expectedResult.trim() || seenTitles.has(key)) continue;
    seenTitles.add(key);
    cases.push({
      ...tc,
      title,
      description: tc.description.trim(),
      preconditions: clean(tc.preconditions),
      steps,
      expectedResult: tc.expectedResult.trim(),
      testData: tc.testData.trim(),
    });
  }
  if (cases.length === 0) throw new AIError("invalid_response", "No usable test cases in the response");
  return cases.slice(0, MAX_TEST_CASES);
}
