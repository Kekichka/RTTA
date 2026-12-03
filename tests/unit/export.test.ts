import { describe, expect, it } from "vitest";
import { CSV_COLUMNS, csvField, exportFileName, toCsv, toJsonExport } from "@/src/export";
import type { Project, Requirement, TestCase } from "@/src/domain";

const project: Project = { id: "p", name: "Shop / Checkout", description: "", createdAt: "", updatedAt: "" };
const requirement: Requirement = {
  id: "r1", projectId: "p", code: "REQ-001", title: "Скидання пароля", description: "desc", flag: null, createdAt: "", updatedAt: "",
};
const testCase: TestCase = {
  id: "t1", projectId: "p", requirementId: "r1", code: "TC-001", title: 'Title with "quotes", comma',
  description: "multi\nline", type: "negative", priority: "high", preconditions: ["User exists"],
  steps: ["Open page", "Submit"], expectedResult: "=HYPERLINK(evil)", testData: "-1", basedOnAssumption: true, verification: null,
  status: "approved", source: "ai", provider: "anthropic", model: "claude-opus-5-5", edited: true,
  createdAt: "2026-01-01", updatedAt: "2026-01-02",
};

/** Minimal RFC 4180 parser for verification. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\r") continue;
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else field += c;
  }
  return rows;
}

describe("CSV export", () => {
  it("escapes quotes, commas and newlines", () => {
    expect(csvField('a "b", c')).toBe('"a ""b"", c"');
    expect(csvField("x\ny")).toBe('"x\ny"');
    expect(csvField("plain")).toBe("plain");
  });

  it("neutralises spreadsheet formulas but keeps negative numbers", () => {
    expect(csvField("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvField("@cmd")).toBe("'@cmd");
    expect(csvField("-1")).toBe("-1");
    expect(csvField("-cmd")).toBe("'-cmd");
  });

  it("produces a header row and one row per test case with the stored data", () => {
    const csv = toCsv([testCase], [requirement]);
    expect(csv.startsWith("﻿")).toBe(true);
    const rows = parseCsv(csv.slice(1));
    expect(rows[0]).toEqual([...CSV_COLUMNS]);
    expect(rows).toHaveLength(2);
    const row = Object.fromEntries(CSV_COLUMNS.map((c, i) => [c, rows[1][i]]));
    expect(row).toMatchObject({
      ID: "TC-001", "Requirement ID": "REQ-001", "Requirement title": "Скидання пароля",
      Title: 'Title with "quotes", comma', Description: "multi\nline", Type: "negative", Status: "approved",
      Steps: "1. Open page\n2. Submit", "Expected result": "'=HYPERLINK(evil)", "Test data": "-1",
      "Based on assumption": "yes", Source: "ai", "Edited by user": "yes",
    });
  });

  it("exports only the header for an empty suite", () => {
    expect(parseCsv(toCsv([], [requirement]).slice(1))).toHaveLength(1);
  });
});

describe("JSON export", () => {
  it("contains project, requirements and test cases with human-readable IDs", () => {
    const data = toJsonExport(project, [testCase], [requirement]);
    expect(data.format).toBe("rtta-test-suite");
    expect(data.project.name).toBe("Shop / Checkout");
    expect(data.requirements).toEqual([{ id: "REQ-001", title: "Скидання пароля", description: "desc" }]);
    expect(data.testCases[0]).toMatchObject({ id: "TC-001", requirementId: "REQ-001", steps: ["Open page", "Submit"], editedByUser: true });
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });

  it("builds a safe file name", () => {
    expect(exportFileName(project, "csv")).toBe("rtta-shop-checkout-test-cases.csv");
    expect(exportFileName({ ...project, name: "Проєкт" }, "json")).toBe("rtta-project-test-cases.json");
  });
});
