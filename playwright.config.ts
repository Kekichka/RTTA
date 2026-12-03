import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests run against a production build in demo mode with an isolated database.
 * The system Microsoft Edge (Chromium) is used; set PW_CHANNEL=chromium to use Playwright's bundled browser.
 */
const PORT = 3200;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL ?? "msedge",
    trace: "retain-on-failure",
    acceptDownloads: true,
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/status`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { AI_PROVIDER: "demo", RTTA_DB_PATH: "./test-results/e2e/rtta.db" },
  },
});
