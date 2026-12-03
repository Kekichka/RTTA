import type { Requirement, TestCase } from "./domain";

/**
 * Coverage rules (used consistently across UI, API, docs and tests):
 *  - covered: the requirement has at least one APPROVED test case;
 *  - pending: no approved cases, but at least one DRAFT (awaiting human review);
 *  - uncovered: no approved and no draft cases (rejected cases never count).
 * Coverage % = covered requirements / total requirements × 100, rounded to an integer (0 when empty).
 */
export type CoverageStatus = "covered" | "pending" | "uncovered";

export interface RequirementCoverage {
  requirementId: string;
  code: string;
  title: string;
  status: CoverageStatus;
  total: number;
  approved: number;
  draft: number;
  rejected: number;
  testCases: { id: string; code: string; title: string; status: TestCase["status"]; type: TestCase["type"] }[];
}

export interface CoverageReport {
  requirements: RequirementCoverage[];
  totals: {
    requirements: number;
    covered: number;
    pending: number;
    uncovered: number;
    testCases: number;
    approved: number;
    draft: number;
    rejected: number;
    coveragePercent: number;
  };
  /** Test cases whose requirement is not in the given list (should not happen with FK integrity). */
  orphanTestCaseIds: string[];
}

export function computeCoverage(
  requirements: Pick<Requirement, "id" | "code" | "title">[],
  testCases: Pick<TestCase, "id" | "code" | "title" | "status" | "type" | "requirementId">[],
): CoverageReport {
  const byReq = new Map<string, RequirementCoverage>();
  for (const r of requirements) {
    byReq.set(r.id, {
      requirementId: r.id,
      code: r.code,
      title: r.title,
      status: "uncovered",
      total: 0,
      approved: 0,
      draft: 0,
      rejected: 0,
      testCases: [],
    });
  }

  const orphanTestCaseIds: string[] = [];
  const seen = new Set<string>();
  for (const tc of testCases) {
    if (seen.has(tc.id)) continue; // ignore duplicate rows defensively
    seen.add(tc.id);
    const entry = byReq.get(tc.requirementId);
    if (!entry) {
      orphanTestCaseIds.push(tc.id);
      continue;
    }
    entry.total += 1;
    entry[tc.status] += 1;
    entry.testCases.push({ id: tc.id, code: tc.code, title: tc.title, status: tc.status, type: tc.type });
  }

  const list = [...byReq.values()];
  for (const e of list) {
    e.status = e.approved > 0 ? "covered" : e.draft > 0 ? "pending" : "uncovered";
  }

  const count = (s: CoverageStatus) => list.filter((e) => e.status === s).length;
  const sum = (k: "total" | "approved" | "draft" | "rejected") => list.reduce((acc, e) => acc + e[k], 0);
  const covered = count("covered");

  return {
    requirements: list,
    totals: {
      requirements: list.length,
      covered,
      pending: count("pending"),
      uncovered: count("uncovered"),
      testCases: sum("total"),
      approved: sum("approved"),
      draft: sum("draft"),
      rejected: sum("rejected"),
      coveragePercent: list.length === 0 ? 0 : Math.round((covered / list.length) * 100),
    },
    orphanTestCaseIds,
  };
}
