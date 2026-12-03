import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildQueries, toJsonl } from "@/evals/queries";

describe("evals/queries.jsonl", () => {
  it("is up to date with the benchmark and the refusal set (run `npm run evals:export`)", () => {
    const onDisk = fs.readFileSync(path.join(process.cwd(), "evals", "queries.jsonl"), "utf8").replace(/\r\n/g, "\n");
    expect(onDisk).toBe(toJsonl(buildQueries()));
  });

  it("has the course fields on every line, and refusal queries expect a flag", () => {
    const lines = buildQueries();
    expect(lines).toHaveLength(10);
    for (const l of lines) expect(Object.keys(l)).toEqual(["id", "query", "expected", "must_cite", "tags"]);
    expect(lines.filter((l) => l.expected.kind === "flag").map((l) => l.id)).toEqual(["X-01", "X-02", "X-03", "X-04", "X-05"]);
  });
});
