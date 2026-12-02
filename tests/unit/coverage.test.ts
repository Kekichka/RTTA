import { describe, expect, it } from "vitest";
import { computeCoverage } from "@/lib/coverage";

const req = (id: string) => ({ id, code: id.toUpperCase(), title: `Req ${id}` });
const tc = (id: string, requirementId: string, status: "draft" | "approved" | "rejected") => ({
  id, code: id, title: id, status, type: "positive" as const, requirementId,
});

describe("computeCoverage", () => {
  it("returns 0% and zero totals for an empty project", () => {
    const r = computeCoverage([], []);
    expect(r.totals).toMatchObject({ requirements: 0, covered: 0, coveragePercent: 0, testCases: 0 });
  });

  it("classifies covered / pending / uncovered from stored links", () => {
    const r = computeCoverage(
      [req("a"), req("b"), req("c"), req("d")],
      [tc("1", "a", "approved"), tc("2", "a", "draft"), tc("3", "b", "draft"), tc("4", "c", "rejected")],
    );
    const status = Object.fromEntries(r.requirements.map((x) => [x.requirementId, x.status]));
    expect(status).toEqual({ a: "covered", b: "pending", c: "uncovered", d: "uncovered" });
    expect(r.totals).toMatchObject({
      requirements: 4, covered: 1, pending: 1, uncovered: 2,
      testCases: 4, approved: 1, draft: 2, rejected: 1, coveragePercent: 25,
    });
  });

  it("rounds the percentage to an integer", () => {
    const r = computeCoverage([req("a"), req("b"), req("c")], [tc("1", "a", "approved")]);
    expect(r.totals.coveragePercent).toBe(33);
  });

  it("reports test cases linked to unknown requirements and ignores duplicate rows", () => {
    const r = computeCoverage([req("a")], [tc("1", "a", "approved"), tc("1", "a", "approved"), tc("2", "zzz", "approved")]);
    expect(r.orphanTestCaseIds).toEqual(["2"]);
    expect(r.requirements[0].total).toBe(1);
    expect(r.totals.testCases).toBe(1);
  });
});
