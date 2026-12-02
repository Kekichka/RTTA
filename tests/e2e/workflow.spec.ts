import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

async function createProject(page: Page, name: string) {
  await page.getByTestId("project-switcher").click();
  await page.getByRole("banner").getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByTestId("project-switcher")).toContainText(name);
}

test("requirement → analysis → generation → review → traceability → export", async ({ page }) => {
  const projectName = `E2E ${Date.now()}`;

  // Landing page leads into the app.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Requirements/ }).first()).toBeVisible();
  await page.getByRole("link", { name: "Open Workspace" }).click();
  await expect(page).toHaveURL(/\/workspace/);

  // Demo mode is clearly labelled as not AI.
  await expect(page.getByText("Demo mode · not AI").first()).toBeVisible();

  await createProject(page, projectName);

  // Empty project shows the requirement form; empty submission is rejected.
  await page.getByRole("button", { name: "Save requirement" }).click();
  await expect(page.getByText("Title is required")).toBeVisible();
  await page.getByRole("button", { name: "Use example" }).click();
  await page.getByRole("button", { name: "Save requirement" }).click();
  await expect(page.getByTestId("requirement-title")).toHaveText("Password reset via email");

  // Analysis.
  await page.getByRole("button", { name: "Analyse requirement" }).click();
  const analysis = page.getByTestId("analysis-panel");
  await expect(analysis).toBeVisible();
  await expect(analysis.getByText("Demo analysis · not AI")).toBeVisible();
  await expect(analysis.getByText("Missing acceptance criteria").first()).toBeVisible();

  // Generation — cases start as drafts.
  await page.getByRole("button", { name: "Generate test cases" }).click();
  const generated = page.getByTestId("requirement-tests").locator("li");
  await expect(generated.first()).toBeVisible();
  const count = await generated.count();
  expect(count).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId("requirement-tests").getByText("Needs review")).toHaveCount(count);

  // Review in the Test Suite.
  await page.getByRole("link", { name: "Review in Test Suite" }).click();
  await expect(page).toHaveURL(/\/tests\?requirementId=/);
  const cases = page.getByTestId("test-case");
  await expect(cases).toHaveCount(count);

  // Edit TC-001.
  await page.getByRole("button", { name: "Edit TC-001" }).click();
  await page.getByLabel("Title").fill("Reset password with a registered email (edited)");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(cases.first()).toContainText("(edited)");
  await expect(cases.first()).toContainText("Edited");

  // Approve TC-001, reject TC-002, delete TC-003.
  await cases.first().getByRole("button", { name: "Approve", exact: true }).click();
  await expect(cases.first()).toContainText("Approved");
  await cases.nth(1).getByRole("button", { name: "Reject", exact: true }).click();
  await expect(cases.nth(1)).toContainText("Rejected");
  await page.getByRole("button", { name: "Delete TC-003" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(cases).toHaveCount(count - 1);

  // Filtering.
  await page.getByLabel("Filter by status").selectOption("approved");
  await expect(cases).toHaveCount(1);

  // Export (filtered CSV) contains the stored, edited data.
  await page.getByRole("button", { name: "Export" }).click();
  const [csvDownload] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /^CSV/ }).click()]);
  const csv = fs.readFileSync((await csvDownload.path())!, "utf8");
  expect(csv).toContain("Reset password with a registered email (edited)");
  expect(csv.trim().split("\r\n")).toHaveLength(2);

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(cases).toHaveCount(count - 1);
  await page.getByRole("button", { name: "Export" }).click();
  const [jsonDownload] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /^JSON/ }).click()]);
  const data = JSON.parse(fs.readFileSync((await jsonDownload.path())!, "utf8"));
  expect(data.project.name).toBe(projectName);
  expect(data.testCases).toHaveLength(count - 1);
  expect(data.testCases.every((t: { source: string }) => t.source === "demo")).toBe(true);

  // Traceability: 1 requirement covered → 100%.
  await page.getByRole("link", { name: "Traceability" }).click();
  await expect(page.getByTestId("coverage-percent")).toHaveText("100%");

  // A second requirement without tests lowers coverage to 50% and appears as a gap.
  await page.getByRole("link", { name: "Workspace" }).click();
  await page.getByRole("button", { name: "New", exact: true }).click();
  await page.getByLabel("Title").fill("Order cancellation");
  await page.getByLabel("Requirement / user story").fill("As a customer, I want to cancel an order within 30 minutes of placing it.");
  await page.getByRole("button", { name: "Save requirement" }).click();
  await expect(page.getByTestId("requirement-title")).toHaveText("Order cancellation");
  await page.getByRole("link", { name: "Traceability" }).click();
  await expect(page.getByTestId("coverage-percent")).toHaveText("50%");
  await expect(page.getByText(/Gaps: 1 requirement/)).toBeVisible();
  await expect(page.getByTestId("rtm-table")).toContainText("REQ-002");

  // Persistence: a full reload keeps everything.
  await page.reload();
  await expect(page.getByTestId("coverage-percent")).toHaveText("50%");
  await page.goto("/tests");
  await expect(page.getByTestId("test-case")).toHaveCount(count - 1);
  await expect(page.getByTestId("project-switcher")).toContainText(projectName);
});

test("mobile layout renders the workspace without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workspace");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
