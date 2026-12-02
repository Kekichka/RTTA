import { afterEach, beforeEach } from "vitest";
import { openDatabase, setDbForTests } from "@/lib/db";
import { setProviderForTests } from "@/lib/ai";
import { setAgentModelsForTests } from "@/lib/agent";

// Each test gets a fresh in-memory SQLite database and no injected AI provider / agent models.
beforeEach(() => {
  setDbForTests(openDatabase(":memory:"));
});
afterEach(() => {
  setProviderForTests(null);
  setAgentModelsForTests(null);
  setDbForTests(undefined);
});
