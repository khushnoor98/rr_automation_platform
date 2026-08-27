import { test, expect } from "@playwright/test";
import { login, logout, CREDS } from "./helpers";

test.describe("Authentication", () => {
  test("shows login screen when unauthenticated", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 5000 });
  });

  test("quick-fill credential buttons exist for all 6 roles", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    for (const cred of Object.values(CREDS)) {
      await expect(page.getByText(cred.username).first()).toBeVisible();
    }
  });

  test("rejects wrong password - stays on login screen", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.fill('input[type="text"]', "developer");
    await page.fill('input[type="password"]', "wrongpass");
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1200);
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test("developer logs in and lands on Dashboard section", async ({ page }) => {
    await login(page, CREDS.developer);
    // Dashboard section shows these sidebar items
    await expect(page.getByText("Task Manager").first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("My Teams").first()).toBeVisible();
    await expect(page.getByText("My Approvals").first()).toBeVisible();
  });

  test("all 6 roles can log in and out successfully", async ({ page }) => {
    for (const cred of Object.values(CREDS)) {
      await login(page, cred);
      await expect(page.locator('input[type="password"]')).not.toBeVisible();
      await logout(page);
      await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 3000 });
    }
  });

  test("JWT persists across hard reload", async ({ page }) => {
    await login(page, CREDS.developer);
    await page.reload();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(600);
    await expect(page.locator('input[type="password"]')).not.toBeVisible({ timeout: 5000 });
  });

  test("logout clears session - shows login again", async ({ page }) => {
    await login(page, CREDS.developer);
    await logout(page);
    await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 3000 });
  });
});
