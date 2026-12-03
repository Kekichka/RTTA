import { randomUUID } from "node:crypto";
import { isAnalysisStale } from "./staleness";
import { getDb, transaction } from "./db";
import {
  AnalysisResultSchema,
  type Analysis,
  type AnalysisResult,
  type GeneratedTestCase,
  type Project,
  type Requirement,
  type RequirementSummary,
  type TestCase,
  type TestCaseCreate,
  type TestCasePatch,
  type TestSource,
  type AgentRun,
  type RequirementFlag,
  type Verification,
} from "./domain";

/** Thrown for invalid references / missing records; mapped to 4xx by the API layer. */
export class NotFoundError extends Error {}
export class ConflictError extends Error {}

type Row = Record<string, unknown>;
const now = () => new Date().toISOString();
const pad = (n: number) => String(n).padStart(3, "0");

// ---------- mappers ----------

function toProject(r: Row): Project {
  return {
    id: r.id as string,
    name: r.name as string,
    description: r.description as string,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

function toRequirement(r: Row): Requirement {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    code: r.code as string,
    title: r.title as string,
    description: r.description as string,
    flag: r.flag ? (JSON.parse(r.flag as string) as RequirementFlag) : null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

function toAnalysis(r: Row): Analysis {
  return {
    id: r.id as string,
    requirementId: r.requirement_id as string,
    provider: r.provider as string,
    model: r.model as string,
    isDemo: r.is_demo === 1,
    requirementSnapshot: r.requirement_snapshot as string,
    result: AnalysisResultSchema.parse(JSON.parse(r.result as string)),
    createdAt: r.created_at as string,
  };
}

function toTestCase(r: Row): TestCase {
  return {
    id: r.id as string,
    projectId: r.project_id as string,
    requirementId: r.requirement_id as string,
    code: r.code as string,
    title: r.title as string,
    description: r.description as string,
    type: r.type as TestCase["type"],
    priority: r.priority as TestCase["priority"],
    preconditions: JSON.parse(r.preconditions as string),
    steps: JSON.parse(r.steps as string),
    expectedResult: r.expected_result as string,
    testData: r.test_data as string,
    basedOnAssumption: r.based_on_assumption === 1,
    verification: r.verification ? (JSON.parse(r.verification as string) as Verification) : null,
    status: r.status as TestCase["status"],
    source: r.source as TestSource,
    provider: r.provider as string,
    model: r.model as string,
    edited: r.edited === 1,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
  };
}

// ---------- projects ----------

export function listProjects(): Project[] {
  return getDb().prepare("SELECT * FROM projects ORDER BY created_at ASC").all().map((r) => toProject(r as Row));
}

export function getProject(id: string): Project | null {
  const r = getDb().prepare("SELECT * FROM projects WHERE id = ?").get(id);
  return r ? toProject(r as Row) : null;
}

export function requireProject(id: string): Project {
  const p = getProject(id);
  if (!p) throw new NotFoundError("Project not found");
  return p;
}

export function createProject(input: { name: string; description?: string }): Project {
  const id = randomUUID();
  const ts = now();
  getDb()
    .prepare("INSERT INTO projects (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, input.name, input.description ?? "", ts, ts);
  return requireProject(id);
}

export function updateProject(id: string, patch: { name?: string; description?: string }): Project {
  const p = requireProject(id);
  getDb()
    .prepare("UPDATE projects SET name = ?, description = ?, updated_at = ? WHERE id = ?")
    .run(patch.name ?? p.name, patch.description ?? p.description, now(), id);
  return requireProject(id);
}

export function deleteProject(id: string) {
  requireProject(id);
  getDb().prepare("DELETE FROM projects WHERE id = ?").run(id);
}

function takeNumber(projectId: string, column: "next_req_no" | "next_tc_no"): number {
  const db = getDb();
  const row = db.prepare(`SELECT ${column} AS n FROM projects WHERE id = ?`).get(projectId) as { n: number } | undefined;
  if (!row) throw new NotFoundError("Project not found");
  db.prepare(`UPDATE projects SET ${column} = ${column} + 1 WHERE id = ?`).run(projectId);
  return row.n;
}

// ---------- requirements ----------

export function listRequirements(projectId: string): RequirementSummary[] {
  requireProject(projectId);
  const rows = getDb()
    .prepare(
      `SELECT r.*,
        (SELECT COUNT(*) FROM test_cases t WHERE t.requirement_id = r.id) AS tc_count,
        (SELECT COUNT(*) FROM test_cases t WHERE t.requirement_id = r.id AND t.status = 'approved') AS approved_count,
        (SELECT COUNT(*) FROM test_cases t WHERE t.requirement_id = r.id AND t.source <> 'manual' AND t.created_at < r.updated_at) AS outdated_count,
        (SELECT a.requirement_snapshot FROM analyses a WHERE a.requirement_id = r.id ORDER BY a.created_at DESC, a.rowid DESC LIMIT 1) AS a_snapshot,
        (SELECT a.created_at FROM analyses a WHERE a.requirement_id = r.id ORDER BY a.created_at DESC, a.rowid DESC LIMIT 1) AS a_created
       FROM requirements r WHERE r.project_id = ? ORDER BY r.created_at ASC, r.code ASC`,
    )
    .all(projectId) as Row[];
  return rows.map((r) => {
    const req = toRequirement(r);
    const hasAnalysis = r.a_snapshot !== null && r.a_snapshot !== undefined;
    return {
      ...req,
      testCaseCount: Number(r.tc_count),
      approvedCount: Number(r.approved_count),
      hasAnalysis,
      analysisStale: hasAnalysis
        ? isAnalysisStale({ requirementSnapshot: r.a_snapshot as string, createdAt: r.a_created as string }, req)
        : false,
      outdatedTestCount: Number(r.outdated_count),
    };
  });
}

export function getRequirement(id: string): Requirement | null {
  const r = getDb().prepare("SELECT * FROM requirements WHERE id = ?").get(id);
  return r ? toRequirement(r as Row) : null;
}

export function requireRequirement(id: string): Requirement {
  const r = getRequirement(id);
  if (!r) throw new NotFoundError("Requirement not found");
  return r;
}

export function createRequirement(projectId: string, input: { title: string; description: string }): Requirement {
  return transaction(() => {
    const id = randomUUID();
    const ts = now();
    const code = `REQ-${pad(takeNumber(projectId, "next_req_no"))}`;
    getDb()
      .prepare(
        "INSERT INTO requirements (id, project_id, code, title, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(id, projectId, code, input.title, input.description, ts, ts);
    return requireRequirement(id);
  });
}

export function updateRequirement(id: string, patch: { title?: string; description?: string }): Requirement {
  const r = requireRequirement(id);
  const title = patch.title ?? r.title;
  const description = patch.description ?? r.description;
  // A save without content changes must not mark analyses / test cases as outdated.
  if (title === r.title && description === r.description) return r;
  // A flag set by the agent refers to the old text, so it is cleared with the content change.
  getDb()
    .prepare("UPDATE requirements SET title = ?, description = ?, flag = NULL, updated_at = ? WHERE id = ?")
    .run(title, description, now(), id);
  return requireRequirement(id);
}

export function deleteRequirement(id: string) {
  requireRequirement(id);
  getDb().prepare("DELETE FROM requirements WHERE id = ?").run(id);
}

// ---------- analyses ----------

export function saveAnalysis(input: {
  requirementId: string;
  provider: string;
  model: string;
  isDemo: boolean;
  requirementSnapshot: string;
  result: AnalysisResult;
}): Analysis {
  const id = randomUUID();
  getDb()
    .prepare(
      "INSERT INTO analyses (id, requirement_id, provider, model, is_demo, requirement_snapshot, result, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      id,
      input.requirementId,
      input.provider,
      input.model,
      input.isDemo ? 1 : 0,
      input.requirementSnapshot,
      JSON.stringify(input.result),
      now(),
    );
  return toAnalysis(getDb().prepare("SELECT * FROM analyses WHERE id = ?").get(id) as Row);
}

export function getLatestAnalysis(requirementId: string): Analysis | null {
  const r = getDb()
    .prepare("SELECT * FROM analyses WHERE requirement_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .get(requirementId);
  return r ? toAnalysis(r as Row) : null;
}

// ---------- test cases ----------

export interface TestCaseFilter {
  requirementId?: string;
  status?: string;
  type?: string;
  priority?: string;
}

export function listTestCases(projectId: string, filter: TestCaseFilter = {}): TestCase[] {
  requireProject(projectId);
  const where = ["project_id = ?"];
  const params: string[] = [projectId];
  for (const [key, col] of [
    ["requirementId", "requirement_id"],
    ["status", "status"],
    ["type", "type"],
    ["priority", "priority"],
  ] as const) {
    const v = filter[key];
    if (v) {
      where.push(`${col} = ?`);
      params.push(v);
    }
  }
  return getDb()
    .prepare(`SELECT * FROM test_cases WHERE ${where.join(" AND ")} ORDER BY created_at ASC, code ASC`)
    .all(...params)
    .map((r) => toTestCase(r as Row));
}

export function getTestCase(id: string): TestCase | null {
  const r = getDb().prepare("SELECT * FROM test_cases WHERE id = ?").get(id);
  return r ? toTestCase(r as Row) : null;
}

export function requireTestCase(id: string): TestCase {
  const t = getTestCase(id);
  if (!t) throw new NotFoundError("Test case not found");
  return t;
}

function insertTestCase(
  projectId: string,
  requirementId: string,
  tc: GeneratedTestCase,
  meta: { source: TestSource; provider: string; model: string },
  verification: Verification | null = null,
): string {
  const id = randomUUID();
  const ts = now();
  const code = `TC-${pad(takeNumber(projectId, "next_tc_no"))}`;
  getDb()
    .prepare(
      `INSERT INTO test_cases (id, project_id, requirement_id, code, title, description, type, priority,
        preconditions, steps, expected_result, test_data, based_on_assumption, status, source, provider, model,
        edited, verification, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, 0, ?, ?, ?)`,
    )
    .run(
      id,
      projectId,
      requirementId,
      code,
      tc.title,
      tc.description,
      tc.type,
      tc.priority,
      JSON.stringify(tc.preconditions),
      JSON.stringify(tc.steps),
      tc.expectedResult,
      tc.testData,
      tc.basedOnAssumption ? 1 : 0,
      meta.source,
      meta.provider,
      meta.model,
      verification ? JSON.stringify(verification) : null,
      ts,
      ts,
    );
  return id;
}

/**
 * Saves test cases that passed the verifier gate. With `replaceDrafts` (first save of an agent run) the
 * requirement's unreviewed generated drafts are replaced; approved/rejected and manual cases are kept.
 */
export function saveVerifiedTestCases(
  requirementId: string,
  cases: { testCase: GeneratedTestCase; verification: Verification }[],
  meta: { source: Exclude<TestSource, "manual">; provider: string; model: string },
  replaceDrafts: boolean,
): { created: TestCase[]; replaced: number } {
  const req = requireRequirement(requirementId);
  return transaction(() => {
    const replaced = replaceDrafts
      ? Number(
          getDb()
            .prepare("DELETE FROM test_cases WHERE requirement_id = ? AND status = 'draft' AND source IN ('ai','demo')")
            .run(requirementId).changes,
        )
      : 0;
    const ids = cases.map((c) => insertTestCase(req.projectId, requirementId, c.testCase, meta, c.verification));
    return { created: ids.map(requireTestCase), replaced };
  });
}

// ---------- agent: flags and runs ----------

export function setRequirementFlag(id: string, flag: RequirementFlag | null) {
  requireRequirement(id);
  getDb().prepare("UPDATE requirements SET flag = ? WHERE id = ?").run(flag ? JSON.stringify(flag) : null, id);
}

export function saveAgentRun(run: Omit<AgentRun, "id" | "createdAt">): AgentRun {
  const stored: AgentRun = { ...run, id: randomUUID(), createdAt: now() };
  getDb()
    .prepare("INSERT INTO agent_runs (id, requirement_id, result, created_at) VALUES (?, ?, ?, ?)")
    .run(stored.id, stored.requirementId, JSON.stringify(stored), stored.createdAt);
  return stored;
}

export function getLatestAgentRun(requirementId: string): AgentRun | null {
  const r = getDb()
    .prepare("SELECT result FROM agent_runs WHERE requirement_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .get(requirementId) as { result: string } | undefined;
  return r ? (JSON.parse(r.result) as AgentRun) : null;
}

export function createManualTestCase(projectId: string, input: TestCaseCreate): TestCase {
  const req = requireRequirement(input.requirementId);
  if (req.projectId !== projectId) throw new ConflictError("Requirement belongs to a different project");
  return transaction(() =>
    requireTestCase(
      insertTestCase(projectId, req.id, { ...input, basedOnAssumption: false }, {
        source: "manual",
        provider: "",
        model: "",
      }),
    ),
  );
}

const CONTENT_FIELDS = ["title", "description", "type", "priority", "preconditions", "steps", "expectedResult", "testData"] as const;

export function updateTestCase(id: string, patch: TestCasePatch): TestCase {
  const tc = requireTestCase(id);
  if (patch.requirementId && patch.requirementId !== tc.requirementId) {
    const req = getRequirement(patch.requirementId);
    if (!req) throw new NotFoundError("Linked requirement not found");
    if (req.projectId !== tc.projectId) throw new ConflictError("Requirement belongs to a different project");
  }
  const next = { ...tc, ...patch };
  const contentChanged = CONTENT_FIELDS.some((f) => patch[f] !== undefined && JSON.stringify(patch[f]) !== JSON.stringify(tc[f]));
  getDb()
    .prepare(
      `UPDATE test_cases SET requirement_id = ?, title = ?, description = ?, type = ?, priority = ?, preconditions = ?,
        steps = ?, expected_result = ?, test_data = ?, status = ?, edited = ?, updated_at = ? WHERE id = ?`,
    )
    .run(
      next.requirementId,
      next.title,
      next.description,
      next.type,
      next.priority,
      JSON.stringify(next.preconditions),
      JSON.stringify(next.steps),
      next.expectedResult,
      next.testData,
      next.status,
      tc.edited || contentChanged ? 1 : 0,
      now(),
      id,
    );
  return requireTestCase(id);
}

export function deleteTestCase(id: string) {
  requireTestCase(id);
  getDb().prepare("DELETE FROM test_cases WHERE id = ?").run(id);
}
