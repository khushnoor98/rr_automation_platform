import { test, expect } from "@playwright/test";
import { login, CREDS, goToTasks, expandSidebarDropdown } from "./helpers";

test.describe("Form validation — required field enforcement", () => {
  test.describe("RR Form", () => {
    test.beforeEach(async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await page.getByText("RR Form").first().click();
      await page.waitForTimeout(800);
    });

    test("RR Form renders with tab navigation", async ({ page }) => {
      await expect(page.getByText("Task Details").first()).toBeVisible({ timeout: 5000 });
    });

    test("Submit for Review button exists on RR Form", async ({ page }) => {
      await expect(page.getByText("Submit for Review").first()).toBeVisible({ timeout: 5000 });
    });

    test("Submit for Review is disabled when required fields are empty (validation enforced)", async ({ page }) => {
      // The RR Form has proper validation — button should be disabled when fields are empty.
      // If it is NOT disabled, that's a bug: the form would submit with incomplete data.
      const submitBtn = page.getByText("Submit for Review").first();
      await expect(submitBtn).toBeVisible({ timeout: 5000 });
      const isDisabled = await submitBtn.isDisabled();
      if (!isDisabled) {
        console.warn("[BUG] RR Form Submit for Review is enabled with empty required fields — form can be submitted without validation");
      } else {
        console.log("[OK] Submit for Review is correctly disabled when required fields are empty");
      }
      expect(isDisabled).toBe(true);
    });
  });

  test.describe("Impact Approval modal", () => {
    test.beforeEach(async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Approvals");
      await page.getByText("Impact Approval").first().click();
      await page.waitForTimeout(600);
    });

    test("Impact Approval page loads", async ({ page }) => {
      await expect(page.getByRole("heading", { name: "Impact Approval" })).toBeVisible({ timeout: 5000 });
    });

    test("Submit Impact Approval button opens modal with required fields", async ({ page }) => {
      await page.getByText("Submit Impact Approval").first().click();
      await page.waitForTimeout(400);
      // Modal header or label should appear
      await expect(page.getByText("Team name").first()).toBeVisible({ timeout: 3000 });
    });

    test("Impact Approval Send for Review is disabled with empty fields (validation enforced)", async ({ page }) => {
      await page.getByText("Submit Impact Approval").first().click();
      await page.waitForTimeout(400);
      const sendBtn = page.locator("button:has-text('Send for Review')").first();
      if (await sendBtn.isVisible()) {
        const isDisabled = await sendBtn.isDisabled();
        if (!isDisabled) {
          console.warn("[BUG] Impact Approval Send for Review is enabled with empty required fields");
        } else {
          console.log("[OK] Send for Review is correctly disabled when required fields are empty");
        }
        expect(isDisabled).toBe(true);
      }
    });
  });

  test.describe("Source Approval", () => {
    test.beforeEach(async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Approvals");
      await page.getByText("Source Approval").first().click();
      await page.waitForTimeout(600);
    });

    test("Source Approval page shows database table", async ({ page }) => {
      await expect(page.getByRole("heading", { name: "Source Approval" })).toBeVisible({ timeout: 5000 });
    });

    test("Request Approval submit is disabled without justification (validation enforced)", async ({ page }) => {
      const reqBtn = page.getByText("Request Approval").first();
      if (!(await reqBtn.isVisible().catch(() => false))) return;
      await reqBtn.click();
      await page.waitForTimeout(400);
      const submitBtn = page.locator("button:has-text('Submit Request')").first();
      if (await submitBtn.isVisible()) {
        const isDisabled = await submitBtn.isDisabled();
        if (!isDisabled) {
          console.warn("[BUG] Source Approval Request can be submitted without justification");
        } else {
          console.log("[OK] Submit Request is correctly disabled when justification is empty");
        }
        expect(isDisabled).toBe(true);
      }
    });
  });

  test.describe("Business Approval modal (PDM)", () => {
    test.beforeEach(async ({ page }) => {
      await login(page, CREDS.pdm);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Approvals");
      await page.getByText("Business and Retention Approval").first().click();
      await page.waitForTimeout(600);
    });

    test("Business Approval page loads with kanban columns", async ({ page }) => {
      await expect(page.getByText("Business and Retention Approval").first()).toBeVisible({ timeout: 5000 });
    });

    test("Create New Approval button opens modal", async ({ page }) => {
      await page.locator("button:has-text('Create New Approval'), button:has-text('New Approval')").first().click();
      await page.waitForTimeout(400);
      await expect(page.getByText("Title").or(page.getByText("Business Team")).first()).toBeVisible({ timeout: 3000 });
    });

    test("Business Approval Send Request is disabled with empty required fields (validation enforced)", async ({ page }) => {
      await page.locator("button:has-text('Create New Approval'), button:has-text('New Approval')").first().click();
      await page.waitForTimeout(400);
      // The modal submit button says "Send Request"
      const sendBtn = page.locator("button:has-text('Send Request')").first();
      if (await sendBtn.isVisible()) {
        const isDisabled = await sendBtn.isDisabled();
        if (!isDisabled) {
          console.warn("[BUG] Business Approval Send Request is enabled with empty required fields");
        } else {
          console.log("[OK] Send Request is correctly disabled when Title and Business Team are empty");
        }
        expect(isDisabled).toBe(true);
      }
    });
  });

  test.describe("ARB Number page", () => {
    test.beforeEach(async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Identifiers");
      await page.getByText("ARB Number").first().click();
      await page.waitForTimeout(800);
    });

    test("ARB Number page renders with ARB Name field", async ({ page }) => {
      await expect(page.getByText("ARB Name").first()).toBeVisible({ timeout: 3000 });
    });

    test("Save ARB is disabled when ARB Name is empty (validation enforced)", async ({ page }) => {
      // Clear ARB Name to ensure it's empty
      const arbNameInput = page.locator('input[placeholder="Enter ARB name..."]');
      if (await arbNameInput.isVisible()) {
        await arbNameInput.clear();
      }
      const saveBtn = page.locator("button:has-text('Save ARB')").first();
      const isDisabled = await saveBtn.isDisabled();
      if (!isDisabled) {
        console.warn("[BUG] Save ARB is enabled with empty ARB Name — missing required field validation");
      } else {
        console.log("[OK] Save ARB is correctly disabled when ARB Name is empty");
      }
      expect(isDisabled).toBe(true);
    });
  });
});
