import { afterEach, beforeEach } from "vitest";
import { openDatabase, setDbForTests } from "@/src/db";
import { setProviderForTests } from "@/src/ai";
import { setAgentModelsForTests } from "@/src/agent";

// Each test gets a fresh in-memory SQLite database and no injected AI provider / agent models.
beforeEach(() => {
  setDbForTests(openDatabase(":memory:"));
});
afterEach(() => {
  setProviderForTests(null);
  setAgentModelsForTests(null);
  setDbForTests(undefined);
});
