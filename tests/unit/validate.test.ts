import { describe, expect, it } from "vitest";
import { AIError } from "@/lib/ai/errors";
import { MAX_TEST_CASES, extractJson, validateAnalysis, validateGeneration } from "@/lib/ai/validate";
import { validAnalysis, validCase } from "../fixtures";

describe("extractJson", () => {
  it("parses plain JSON, fenced JSON and JSON surrounded by prose", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('Here you go: {"a":3} hope it helps')).toEqual({ a: 3 });
  });

  it("throws invalid_response for non-JSON", () => {
    expect(() => extractJson("Sorry, I cannot do that")).toThrow(AIError);
    try { extractJson("{broken"); } catch (e) { expect((e as AIError).code).toBe("invalid_response"); }
  });
});

describe("validateAnalysis", () => {
  it("accepts a valid analysis and trims empty list entries", () => {
    const r = validateAnalysis({ ...validAnalysis, questions: ["Q1", "  ", ""] });
    expect(r.questions).toEqual(["Q1"]);
  });

  it("rejects unknown categories, missing fields and empty summaries", () => {
    expect(() => validateAnalysis({ ...validAnalysis, issues: [{ ...validAnalysis.issues[0], category: "typo" }] })).toThrow(AIError);
    const noSummary: Partial<typeof validAnalysis> = { ...validAnalysis };
    delete noSummary.summary;
    expect(() => validateAnalysis(noSummary)).toThrow(AIError);
    expect(() => validateAnalysis({ ...validAnalysis, summary: "  " })).toThrow(/unexpected format/);
  });
});

describe("validateGeneration", () => {
  it("drops duplicates and cases without steps or expected result", () => {
    const r = validateGeneration({
      testCases: [
        validCase("A"),
        validCase("a"), // duplicate title (case-insensitive)
        { ...validCase("B"), steps: ["  "] },
        { ...validCase("C"), expectedResult: "" },
        validCase("D"),
      ],
    });
    expect(r.map((c) => c.title)).toEqual(["A", "D"]);
  });

  it("caps the number of cases", () => {
    const many = Array.from({ length: 30 }, (_, i) => validCase(`T${i}`));
    expect(validateGeneration({ testCases: many })).toHaveLength(MAX_TEST_CASES);
  });

  it("fails when nothing usable remains or the type is invalid", () => {
    expect(() => validateGeneration({ testCases: [] })).toThrow(AIError);
    expect(() => validateGeneration({ testCases: [{ ...validCase("X"), type: "smoke" }] })).toThrow(AIError);
    expect(() => validateGeneration({ cases: [] })).toThrow(AIError);
  });
});
