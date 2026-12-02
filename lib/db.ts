import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

/**
 * SQLite access through Node's built-in `node:sqlite` module.
 * The database file defaults to ./data/rtta.db and can be overridden with RTTA_DB_PATH
 * (":memory:" is used by the automated tests).
 */

const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    next_req_no INTEGER NOT NULL DEFAULT 1,
    next_tc_no INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS requirements (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (project_id, code)
  );
  CREATE INDEX IF NOT EXISTS idx_requirements_project ON requirements(project_id);

  CREATE TABLE IF NOT EXISTS analyses (
    id TEXT PRIMARY KEY,
    requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    requirement_snapshot TEXT NOT NULL,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_analyses_requirement ON analyses(requirement_id, created_at);

  CREATE TABLE IF NOT EXISTS test_cases (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL,
    priority TEXT NOT NULL CHECK (priority IN ('high','medium','low')),
    preconditions TEXT NOT NULL DEFAULT '[]',
    steps TEXT NOT NULL DEFAULT '[]',
    expected_result TEXT NOT NULL,
    test_data TEXT NOT NULL DEFAULT '',
    based_on_assumption INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','rejected')),
    source TEXT NOT NULL CHECK (source IN ('ai','demo','manual')),
    provider TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    edited INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (project_id, code)
  );
  CREATE INDEX IF NOT EXISTS idx_test_cases_project ON test_cases(project_id);
  CREATE INDEX IF NOT EXISTS idx_test_cases_requirement ON test_cases(requirement_id);
  `,
  // 2: agent loop + verifier gate
  `
  ALTER TABLE test_cases ADD COLUMN verification TEXT;
  ALTER TABLE requirements ADD COLUMN flag TEXT;
  CREATE TABLE IF NOT EXISTS agent_runs (
    id TEXT PRIMARY KEY,
    requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
    result TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_agent_runs_requirement ON agent_runs(requirement_id, created_at);
  `,
];

function migrate(db: DatabaseSync) {
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);");
  const row = db.prepare("SELECT version FROM schema_version").get() as { version: number } | undefined;
  let version = row?.version ?? 0;
  if (!row) db.prepare("INSERT INTO schema_version (version) VALUES (0)").run();
  while (version < MIGRATIONS.length) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[version]);
      version += 1;
      db.prepare("UPDATE schema_version SET version = ?").run(version);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

// Cache the connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __rttaDb?: DatabaseSync };

export function openDatabase(file: string): DatabaseSync {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__rttaDb) {
    const file = process.env.RTTA_DB_PATH || path.join(process.cwd(), "data", "rtta.db");
    globalForDb.__rttaDb = openDatabase(file);
  }
  return globalForDb.__rttaDb;
}

/** Test helper: replace the shared connection (e.g. with a fresh in-memory DB). */
export function setDbForTests(db: DatabaseSync | undefined) {
  globalForDb.__rttaDb?.close?.();
  globalForDb.__rttaDb = db;
}

export function transaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
