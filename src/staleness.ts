import type { Analysis, Requirement, TestCase } from "./domain";

/**
 * Detects analyses and generated test cases that were produced for an older version of a requirement.
 * Pure functions — used by the server (generation input) and by the UI (warnings).
 */

type ReqContent = Pick<Requirement, "title" | "description">;

/** Content key stored with every analysis (title + description). */
export function requirementFingerprint(r: ReqContent): string {
  return `${r.title.trim()}\n\n${r.description.trim()}`;
}

/**
 * An analysis is current when it was made for the requirement's present title and description.
 * Analyses stored by earlier versions kept only the description; they count as current if the
 * description matches and the requirement has not been edited since.
 */
export function isAnalysisStale(
  analysis: Pick<Analysis, "requirementSnapshot" | "createdAt">,
  requirement: ReqContent & Pick<Requirement, "updatedAt">,
): boolean {
  if (analysis.requirementSnapshot === requirementFingerprint(requirement)) return false;
  const legacyCurrent =
    analysis.requirementSnapshot === requirement.description && analysis.createdAt >= requirement.updatedAt;
  return !legacyCurrent;
}

/** Generated (AI / demo) test cases created before the requirement's last content change. */
export function outdatedGeneratedCases<T extends Pick<TestCase, "source" | "createdAt">>(
  testCases: T[],
  requirement: Pick<Requirement, "updatedAt">,
): T[] {
  return testCases.filter((t) => t.source !== "manual" && t.createdAt < requirement.updatedAt);
}
