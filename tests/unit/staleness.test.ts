import { describe, expect, it } from "vitest";
import { isAnalysisStale, outdatedGeneratedCases, requirementFingerprint } from "@/src/staleness";

const req = { title: "Reset", description: "As a user I want to reset my password", updatedAt: "2026-01-01T10:00:00.000Z" };

describe("stale analysis detection", () => {
  it("treats an analysis of the current title and text as current", () => {
    expect(isAnalysisStale({ requirementSnapshot: requirementFingerprint(req), createdAt: "2026-01-01T10:00:01.000Z" }, req)).toBe(false);
  });

  it("flags an analysis after the title or the description changed", () => {
    const a = { requirementSnapshot: requirementFingerprint(req), createdAt: "2026-01-01T10:00:01.000Z" };
    expect(isAnalysisStale(a, { ...req, title: "Password reset" })).toBe(true);
    expect(isAnalysisStale(a, { ...req, description: "As a user I want to reset my password by SMS" })).toBe(true);
  });

  it("handles analyses stored with a description-only snapshot", () => {
    const legacy = { requirementSnapshot: req.description, createdAt: "2026-01-01T10:00:01.000Z" };
    expect(isAnalysisStale(legacy, req)).toBe(false);
    // Title edited after the analysis → updatedAt is later → stale.
    expect(isAnalysisStale(legacy, { ...req, title: "New title", updatedAt: "2026-01-01T11:00:00.000Z" })).toBe(true);
  });

  it("lists generated (not manual) cases created before the last change", () => {
    const cases = [
      { id: "a", source: "ai" as const, createdAt: "2026-01-01T09:00:00.000Z" },
      { id: "b", source: "demo" as const, createdAt: "2026-01-01T11:00:00.000Z" },
      { id: "c", source: "manual" as const, createdAt: "2026-01-01T09:00:00.000Z" },
    ];
    expect(outdatedGeneratedCases(cases, req).map((c) => c.id)).toEqual(["a"]);
  });
});
