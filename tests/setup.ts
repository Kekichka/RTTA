import { afterEach, beforeEach } from "vitest";
import { openDatabase, setDbForTests } from "@/lib/db";
import { setProviderForTests } from "@/lib/ai";

// Each test gets a fresh in-memory SQLite database and no injected AI provider.
beforeEach(() => {
  setDbForTests(openDatabase(":memory:"));
});
afterEach(() => {
  setProviderForTests(null);
  setDbForTests(undefined);
});
