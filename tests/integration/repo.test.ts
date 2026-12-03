import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openDatabase, setDbForTests } from "@/src/db";
import type { GeneratedTestCase } from "@/src/domain";
import * as repo from "@/src/repo";
import { requirementFingerprint } from "@/src/staleness";
import { validAnalysis, validCase } from "../fixtures";

const PASSED = { verdict: "pass" as const, model: "fake-verifier", isDemo: false, issues: [] };
/** First save of a run: replaces unreviewed generated drafts (as the agent's save_test_cases does). */
const saveGenerated = (requirementId: string, cases: GeneratedTestCase[], meta: { source: "ai" | "demo"; provider: string; model: string }) =>
  repo.saveVerifiedTestCases(requirementId, cases.map((testCase) => ({ testCase, verification: PASSED })), meta, true);

const setup = () => {
  const p = repo.createProject({ name: "Shop" });
  const r = repo.createRequirement(p.id, { title: "Reset", description: "As a user I want to reset my password" });
  return { p, r };
};

describe("projects and requirements", () => {
  it("creates, edits and lists requirements with sequential IDs", () => {
    const { p, r } = setup();
    const r2 = repo.createRequirement(p.id, { title: "Login", description: "As a user I want to log in" });
    expect([r.code, r2.code]).toEqual(["REQ-001", "REQ-002"]);
    const edited = repo.updateRequirement(r.id, { description: "Changed text of the requirement" });
    expect(edited.title).toBe("Reset");
    expect(edited.description).toBe("Changed text of the requirement");
    expect(repo.listRequirements(p.id).map((x) => x.code)).toEqual(["REQ-001", "REQ-002"]);
  });

  it("reports outdated analyses and generated cases after a title-only edit, but not after a no-op save", async () => {
    const { p, r } = setup();
    repo.saveAnalysis({ requirementId: r.id, provider: "x", model: "m", isDemo: false, requirementSnapshot: requirementFingerprint(r), result: validAnalysis });
    saveGenerated(r.id, [validCase("A")], { source: "ai", provider: "x", model: "m" });
    await new Promise((res) => setTimeout(res, 5));
    const same = repo.updateRequirement(r.id, { title: r.title, description: r.description });
    expect(same.updatedAt).toBe(r.updatedAt);
    expect(repo.listRequirements(p.id)[0]).toMatchObject({ hasAnalysis: true, analysisStale: false, outdatedTestCount: 0 });
    repo.updateRequirement(r.id, { title: "Reset password" });
    expect(repo.listRequirements(p.id)[0]).toMatchObject({ analysisStale: true, outdatedTestCount: 1 });
  });

  it("does not reuse IDs after deletion", () => {
    const { p, r } = setup();
    repo.deleteRequirement(r.id);
    expect(repo.createRequirement(p.id, { title: "X", description: "Another requirement" }).code).toBe("REQ-002");
  });

  it("rejects requirements for a missing project", () => {
    expect(() => repo.createRequirement("nope", { title: "x", description: "xxxxxxxxxxxx" })).toThrow(repo.NotFoundError);
  });

  it("cascades deletion of a requirement to analyses and test cases", () => {
    const { p, r } = setup();
    repo.saveAnalysis({ requirementId: r.id, provider: "x", model: "m", isDemo: false, requirementSnapshot: r.description, result: validAnalysis });
    saveGenerated(r.id, [validCase("A")], { source: "ai", provider: "x", model: "m" });
    repo.deleteRequirement(r.id);
    expect(repo.listTestCases(p.id)).toHaveLength(0);
    expect(repo.getLatestAnalysis(r.id)).toBeNull();
  });
});

describe("test cases", () => {
  it("stores generated cases as drafts and regeneration replaces only drafts", () => {
    const { p, r } = setup();
    const first = saveGenerated(r.id, [validCase("A"), validCase("B")], { source: "ai", provider: "x", model: "m" });
    expect(first.created.every((c) => c.status === "draft")).toBe(true);
    repo.updateTestCase(first.created[0].id, { status: "approved" });
    const second = saveGenerated(r.id, [validCase("C")], { source: "ai", provider: "x", model: "m" });
    expect(second.replaced).toBe(1);
    const titles = repo.listTestCases(p.id).map((c) => `${c.code}:${c.title}:${c.status}`);
    expect(titles).toEqual(["TC-001:A:approved", "TC-003:C:draft"]);
  });

  it("marks content edits but not status changes as user edits", () => {
    const { r } = setup();
    const [tc] = saveGenerated(r.id, [validCase("A")], { source: "ai", provider: "x", model: "m" }).created;
    expect(repo.updateTestCase(tc.id, { status: "approved" }).edited).toBe(false);
    const edited = repo.updateTestCase(tc.id, { steps: ["New step"], priority: "low" });
    expect(edited).toMatchObject({ edited: true, steps: ["New step"], priority: "low", status: "approved" });
  });

  it("filters by status, type, priority and requirement", () => {
    const { p, r } = setup();
    const created = saveGenerated(
      r.id,
      [validCase("A"), { ...validCase("B"), type: "negative", priority: "low" }],
      { source: "demo", provider: "demo", model: "rule-based-demo" },
    ).created;
    repo.updateTestCase(created[1].id, { status: "rejected" });
    expect(repo.listTestCases(p.id, { status: "rejected" }).map((c) => c.title)).toEqual(["B"]);
    expect(repo.listTestCases(p.id, { type: "positive" }).map((c) => c.title)).toEqual(["A"]);
    expect(repo.listTestCases(p.id, { priority: "low", requirementId: r.id })).toHaveLength(1);
    expect(created[0].source).toBe("demo");
  });

  it("rejects links to missing or foreign requirements", () => {
    const { r } = setup();
    const other = repo.createProject({ name: "Other" });
    const foreign = repo.createRequirement(other.id, { title: "F", description: "Foreign requirement" });
    const [tc] = saveGenerated(r.id, [validCase("A")], { source: "ai", provider: "x", model: "m" }).created;
    expect(() => repo.updateTestCase(tc.id, { requirementId: foreign.id })).toThrow(repo.ConflictError);
    expect(() => repo.updateTestCase(tc.id, { requirementId: "missing" })).toThrow(repo.NotFoundError);
    expect(() =>
      repo.createManualTestCase(other.id, { requirementId: r.id, title: "t", description: "", type: "positive", priority: "low", preconditions: [], steps: ["s"], expectedResult: "e", testData: "" }),
    ).toThrow(repo.ConflictError);
  });

  it("deletes test cases", () => {
    const { p, r } = setup();
    const [tc] = saveGenerated(r.id, [validCase("A")], { source: "ai", provider: "x", model: "m" }).created;
    repo.deleteTestCase(tc.id);
    expect(repo.listTestCases(p.id)).toHaveLength(0);
    expect(() => repo.deleteTestCase(tc.id)).toThrow(repo.NotFoundError);
  });
});

describe("persistence", () => {
  it("keeps all data after the database file is closed and reopened", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rtta-test-"));
    const file = path.join(dir, "rtta.db");
    try {
      setDbForTests(openDatabase(file));
      const { p, r } = setup();
      repo.saveAnalysis({ requirementId: r.id, provider: "x", model: "m", isDemo: true, requirementSnapshot: r.description, result: validAnalysis });
      const [tc] = saveGenerated(r.id, [validCase("A")], { source: "ai", provider: "x", model: "m" }).created;
      repo.updateTestCase(tc.id, { status: "approved" });
      setDbForTests(undefined); // closes the connection

      setDbForTests(openDatabase(file));
      expect(repo.listProjects().map((x) => x.name)).toEqual(["Shop"]);
      expect(repo.listRequirements(p.id)[0]).toMatchObject({ code: "REQ-001", hasAnalysis: true, approvedCount: 1 });
      expect(repo.getLatestAnalysis(r.id)?.result.issues).toHaveLength(2);
      expect(repo.listTestCases(p.id)[0]).toMatchObject({ title: "A", status: "approved" });
      setDbForTests(undefined);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
