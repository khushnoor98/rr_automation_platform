import { test, expect } from "@playwright/test";
import { login, CREDS, goToTasks, expandSidebarDropdown } from "./helpers";

test.describe("Navigation & Role-based sidebar", () => {
  test("developer Dashboard section shows Task Manager, My Teams, My Approvals", async ({ page }) => {
    await login(page, CREDS.developer);
    await expect(page.getByText("Task Manager").first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("My Teams").first()).toBeVisible();
    await expect(page.getByText("My Approvals").first()).toBeVisible();
  });

  test("developer Tasks section shows Approvals, Identifiers, RR Form, RR Document", async ({ page }) => {
    await login(page, CREDS.developer);
    await goToTasks(page);
    await expect(page.getByText("Approvals").first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("Identifiers").first()).toBeVisible();
    await expect(page.getByText("RR Form").first()).toBeVisible();
    await expect(page.getByText("RR Document").first()).toBeVisible();
  });

  test("developer Identifiers dropdown expands to show User Story ID and ARB Number (Normal RR)", async ({ page }) => {
    await login(page, CREDS.developer);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Identifiers");
    await expect(page.getByText("User Story ID").first()).toBeVisible({ timeout: 3000 });
    await expect(page.getByText("ARB Number").first()).toBeVisible();
  });

  test("ARB Number not visible when Minor RR is selected", async ({ page }) => {
    await login(page, CREDS.developer);
    // RR type switcher is on the RR Dashboard (Tasks section)
    await goToTasks(page);
    await expect(page.getByText("Minor RR").first()).toBeVisible({ timeout: 5000 });
    await page.getByText("Minor RR").first().click();
    // Confirm the "Change RR type?" dialog
    await page.getByRole("button", { name: "Change type" }).click();
    await page.waitForTimeout(400);
    await expandSidebarDropdown(page, "Identifiers");
    await expect(page.getByText("User Story ID").first()).toBeVisible({ timeout: 3000 });
    await expect(page.getByText("ARB Number")).not.toBeVisible();
  });

  test("ARB Number not visible when Bug Fix RR is selected", async ({ page }) => {
    await login(page, CREDS.developer);
    await goToTasks(page);
    await expect(page.getByText("Bug Fix").first()).toBeVisible({ timeout: 5000 });
    await page.getByText("Bug Fix").first().click();
    // Confirm the "Change RR type?" dialog
    await page.getByRole("button", { name: "Change type" }).click();
    await page.waitForTimeout(400);
    await expandSidebarDropdown(page, "Identifiers");
    await expect(page.getByText("ARB Number")).not.toBeVisible();
  });

  test("developer Approvals dropdown shows Source Approval and Impact Approval", async ({ page }) => {
    await login(page, CREDS.developer);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Approvals");
    await expect(page.getByText("Source Approval").first()).toBeVisible({ timeout: 3000 });
    await expect(page.getByText("Impact Approval").first()).toBeVisible();
  });

  test("pdm Tasks section shows Feature ID, NOT ARB Number or User Story ID", async ({ page }) => {
    await login(page, CREDS.pdm);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Identifiers");
    await expect(page.getByText("Feature ID").first()).toBeVisible({ timeout: 3000 });
    await expect(page.getByText("ARB Number")).not.toBeVisible();
    await expect(page.getByText("User Story ID")).not.toBeVisible();
  });

  test("pdm Approvals shows Business and Retention Approval, not Source/Impact", async ({ page }) => {
    await login(page, CREDS.pdm);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Approvals");
    await expect(page.getByText("Business and Retention Approval").first()).toBeVisible({ timeout: 3000 });
    // "Source Approval" and "Source Approvals" appear on the RR dashboard — use exact match to
    // check only the sidebar label (which should not be present for PDM)
    await expect(page.getByText("Source Approval", { exact: true })).not.toBeVisible();
    await expect(page.getByText("Impact Approval", { exact: true })).not.toBeVisible();
  });

  test("rr-manager has only one nav icon (no Tasks)", async ({ page }) => {
    await login(page, CREDS.rrManager);
    await expect(page.getByText("RR Status").first()).toBeVisible({ timeout: 5000 });
    const navIcons = page.locator('[data-name="Icon Navigation"] [class*="cursor-pointer"]');
    expect(await navIcons.count()).toBe(1);
  });

  test("developer can navigate to ARB Number page", async ({ page }) => {
    await login(page, CREDS.developer);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Identifiers");
    await page.getByText("ARB Number").first().click();
    await page.waitForTimeout(500);
    await expect(page.getByText("Architecture Review Board request details").first()).toBeVisible({ timeout: 3000 });
    await expect(page.getByText("Summary").first()).toBeVisible();
    await expect(page.getByText("Attachments").first()).toBeVisible();
  });

  test("developer can navigate to User Story ID page", async ({ page }) => {
    await login(page, CREDS.developer);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Identifiers");
    await page.getByText("User Story ID").first().click();
    await page.waitForTimeout(500);
    await expect(page.getByRole("heading", { name: "User Story ID" })).toBeVisible({ timeout: 3000 });
  });

  test("rr-team Tasks section shows RR Form and RR Document", async ({ page }) => {
    await login(page, CREDS.rrTeam);
    const tasksIcon = page.locator('[data-name="Icon Navigation"] [class*="cursor-pointer"]').nth(1);
    if (await tasksIcon.isVisible()) await tasksIcon.click();
    await page.waitForTimeout(500);
    await expect(page.getByText("RR Form").first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("RR Document").first()).toBeVisible();
  });

  test("pdm can navigate to Use Case Number page (bug was fixed)", async ({ page }) => {
    await login(page, CREDS.pdm);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Identifiers");
    const useCaseItem = page.getByText("Use Case Number").first();
    await expect(useCaseItem).toBeVisible({ timeout: 3000 });
    await useCaseItem.click();
    await page.waitForTimeout(500);
    // Page should load — NOT show "Select a section from the sidebar"
    const placeholder = await page.getByText("Select a section from the sidebar").isVisible().catch(() => false);
    expect(placeholder).toBe(false);
    await expect(page.getByText("Use Case Number").first()).toBeVisible({ timeout: 3000 });
  });

  test("pdm can navigate to Ranger Policy Approval page (bug was fixed)", async ({ page }) => {
    await login(page, CREDS.pdm);
    await goToTasks(page);
    await expandSidebarDropdown(page, "Approvals");
    const rangerItem = page.getByText("Ranger Policy Approval").first();
    await expect(rangerItem).toBeVisible({ timeout: 3000 });
    await rangerItem.click();
    await page.waitForTimeout(500);
    const placeholder = await page.getByText("Select a section from the sidebar").isVisible().catch(() => false);
    expect(placeholder).toBe(false);
    await expect(page.getByRole("heading", { name: "Ranger Policy Approval" })).toBeVisible({ timeout: 3000 });
  });
});
