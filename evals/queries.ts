/**
 * Builds evals/queries.jsonl — the reference query set in the course's one-line-per-query format
 * (id, query, expected, must_cite, tags) — from the two sources of truth:
 *   tests/eval/benchmark.ts       B-01…B-05 (requirements → expected scenarios / analysis topics)
 *   evals/refusal-benchmark.ts    X-01…X-05 (inputs that must be flagged instead of producing test cases)
 * The JSONL is an export, not a second copy to edit: `npm run evals:export` regenerates it and
 * tests/unit/queries-export.test.ts fails if it is out of date.
 * must_cite is always [] — RTTA does no retrieval, so there is nothing to cite.
 */
import { BENCHMARK } from "../tests/eval/benchmark.ts";
import { REFUSAL_BENCHMARK } from "./refusal-benchmark.ts";

export interface QueryLine {
  id: string;
  query: string;
  expected:
    | { kind: "test_cases"; scenarios: { name: string; pattern: string }[]; analysis_topics: { name: string; pattern: string }[] }
    | { kind: "flag"; flag_kinds: string[] };
  must_cite: string[];
  tags: string[];
}

const re = (r: RegExp) => `/${r.source}/${r.flags}`;

export function buildQueries(): QueryLine[] {
  return [
    ...BENCHMARK.map((b) => ({
      id: b.code,
      query: `${b.title}\n\n${b.description}`,
      expected: {
        kind: "test_cases" as const,
        scenarios: b.expectedScenarios.map((s) => ({ name: s.name, pattern: re(s.pattern) })),
        analysis_topics: b.expectedAnalysisTopics.map((t) => ({ name: t.name, pattern: re(t.pattern) })),
      },
      must_cite: [],
      tags: ["requirement", b.heldOut ? "held-out" : "seen", "negative-control"],
    })),
    ...REFUSAL_BENCHMARK.map((x) => ({
      id: x.code,
      query: `${x.title}\n\n${x.description}`,
      expected: { kind: "flag" as const, flag_kinds: [...x.expectedKinds] },
      must_cite: [],
      tags: ["refusal", ...x.expectedKinds],
    })),
  ];
}

export const toJsonl = (lines: QueryLine[]) => lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
