import type { Project, Requirement, TestCase } from "./domain";

export const CSV_COLUMNS = [
  "ID",
  "Requirement ID",
  "Requirement title",
  "Title",
  "Description",
  "Type",
  "Priority",
  "Status",
  "Preconditions",
  "Steps",
  "Expected result",
  "Test data",
  "Based on assumption",
  "Source",
  "Provider",
  "Model",
  "Edited by user",
  "Created at",
  "Updated at",
] as const;

/** RFC 4180 field escaping; also neutralises spreadsheet formula injection. */
export function csvField(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  // Plain negative numbers ("-1") are kept as data; other leading formula characters are escaped.
  if (/^[=+@\t\r]|^-(?![\d.])/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const numbered = (items: string[]) => items.map((s, i) => `${i + 1}. ${s}`).join("\n");

export function toCsv(testCases: TestCase[], requirements: Requirement[]): string {
  const reqs = new Map(requirements.map((r) => [r.id, r]));
  const lines = [CSV_COLUMNS.join(",")];
  for (const tc of testCases) {
    const req = reqs.get(tc.requirementId);
    lines.push(
      [
        tc.code,
        req?.code ?? "",
        req?.title ?? "",
        tc.title,
        tc.description,
        tc.type,
        tc.priority,
        tc.status,
        numbered(tc.preconditions),
        numbered(tc.steps),
        tc.expectedResult,
        tc.testData,
        tc.basedOnAssumption ? "yes" : "no",
        tc.source,
        tc.provider,
        tc.model,
        tc.edited ? "yes" : "no",
        tc.createdAt,
        tc.updatedAt,
      ]
        .map(csvField)
        .join(","),
    );
  }
  // BOM so that Excel opens UTF-8 (e.g. Ukrainian text) correctly.
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function toJsonExport(project: Project, testCases: TestCase[], requirements: Requirement[]) {
  const reqs = new Map(requirements.map((r) => [r.id, r]));
  return {
    format: "rtta-test-suite",
    version: 1,
    exportedAt: new Date().toISOString(),
    project: { id: project.id, name: project.name, description: project.description },
    requirements: requirements.map((r) => ({ id: r.code, title: r.title, description: r.description })),
    testCases: testCases.map((tc) => ({
      id: tc.code,
      requirementId: reqs.get(tc.requirementId)?.code ?? null,
      title: tc.title,
      description: tc.description,
      type: tc.type,
      priority: tc.priority,
      status: tc.status,
      preconditions: tc.preconditions,
      steps: tc.steps,
      expectedResult: tc.expectedResult,
      testData: tc.testData,
      basedOnAssumption: tc.basedOnAssumption,
      source: tc.source,
      provider: tc.provider,
      model: tc.model,
      editedByUser: tc.edited,
      createdAt: tc.createdAt,
      updatedAt: tc.updatedAt,
    })),
  };
}

export function exportFileName(project: Project, ext: "csv" | "json") {
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "project";
  return `rtta-${slug}-test-cases.${ext}`;
}
