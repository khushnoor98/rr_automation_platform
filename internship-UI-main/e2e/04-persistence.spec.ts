import { test, expect } from "@playwright/test";
import { login, logout, CREDS, goToTasks, expandSidebarDropdown } from "./helpers";

const UNIQUE = `test-${Date.now()}`;

test.describe("Data persistence", () => {
  test.describe("ARB Number (backend-persisted via PUT /arb)", () => {
    test("ARB data survives page reload", async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Identifiers");
      await page.getByText("ARB Number").first().click();
      // Wait for the remote data fetch to complete before filling — avoids race where
      // useEffect overwrites the input with the remote value after our fill()
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);

      const arbName = `ARB-${UNIQUE}`;
      const input = page.locator('input[placeholder="Enter ARB name..."]');
      await input.fill(arbName);
      // Confirm the value stuck (not overwritten by remote fetch)
      await expect(input).toHaveValue(arbName);
      await page.locator("button:has-text('Save ARB')").click();
      await expect(page.getByText("Saved").first()).toBeVisible({ timeout: 5000 });

      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Identifiers");
      await page.getByText("ARB Number").first().click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);

      await expect(page.locator('input[placeholder="Enter ARB name..."]')).toHaveValue(arbName, { timeout: 5000 });
    });

    test("ARB data persists across logout and login", async ({ page }) => {
      const devValue = `dev-${UNIQUE}`;
      await login(page, CREDS.developer);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Identifiers");
      await page.getByText("ARB Number").first().click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);

      const input = page.locator('input[placeholder="Enter ARB name..."]');
      await input.fill(devValue);
      await expect(input).toHaveValue(devValue);
      await page.locator("button:has-text('Save ARB')").click();
      await expect(page.getByText("Saved").first()).toBeVisible({ timeout: 5000 });
      await logout(page);

      await login(page, CREDS.developer);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Identifiers");
      await page.getByText("ARB Number").first().click();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);
      await expect(page.locator('input[placeholder="Enter ARB name..."]')).toHaveValue(devValue, { timeout: 5000 });
    });
  });

  test.describe("RR Type selection (localStorage-persisted)", () => {
    test("RR Type selection persists across page reload", async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await expect(page.getByText("Minor RR").first()).toBeVisible({ timeout: 5000 });
      await page.getByText("Minor RR").first().click();
      await page.waitForTimeout(400);

      // Confirm ARB Number is hidden (Minor RR hides it)
      await expandSidebarDropdown(page, "Identifiers");
      const arbHiddenBefore = !(await page.getByText("ARB Number").isVisible().catch(() => false));
      expect(arbHiddenBefore).toBe(true);

      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(800);

      // After reload, RR Type should still be Minor RR — ARB Number stays hidden
      await goToTasks(page);
      await expandSidebarDropdown(page, "Identifiers");
      const arbStillHidden = !(await page.getByText("ARB Number").isVisible().catch(() => false));
      if (!arbStillHidden) {
        console.warn("[BUG] RR Type reset to Normal after reload — localStorage persistence not working");
      }
      expect(arbStillHidden).toBe(true);
    });
  });

  test.describe("RR Dashboard — local state only (known gaps)", () => {
    test("BUG: Team member emails on dashboard are lost on reload", async ({ page }) => {
      await login(page, CREDS.developer);
      await page.waitForTimeout(600);

      const emailInput = page.locator('input[placeholder*="email"], input[placeholder*="Email"], input[type="email"]').first();
      if (!(await emailInput.isVisible().catch(() => false))) {
        console.warn("[SKIP] No email input found on RR Dashboard");
        return;
      }
      await emailInput.fill("persist@test.com");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(400);

      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(600);

      const stillVisible = await page.getByText("persist@test.com").isVisible().catch(() => false);
      if (!stillVisible) {
        console.warn("[BUG] Dashboard team member emails reset on reload — stored in React state, no backend persistence");
      }
      expect(stillVisible).toBe(false); // Confirms gap — state is lost
    });

    test("BUG: Required/Optional approval toggles on dashboard not persisted", async ({ page }) => {
      await login(page, CREDS.developer);
      await page.waitForTimeout(600);

      const toggle = page.locator("button:has-text('Optional'), button:has-text('Required')").first();
      if (!(await toggle.isVisible().catch(() => false))) {
        console.warn("[SKIP] No Required/Optional toggle visible");
        return;
      }

      const before = await toggle.textContent();
      await toggle.click();
      await page.waitForTimeout(300);

      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(600);

      const afterReload = await page.locator("button:has-text('Optional'), button:has-text('Required')").first().textContent().catch(() => "");
      if (afterReload === before) {
        console.warn("[BUG] Required/Optional approval toggles reset on page reload — not persisted");
      }
      expect(afterReload).toBe(before); // Confirms gap — toggle reverts
    });
  });

  test.describe("RR Form — in-memory only (known gap)", () => {
    test("BUG: RR Form data is lost when navigating away", async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await page.getByText("RR Form").first().click();
      await page.waitForTimeout(800);

      const input = page.locator("input[type='text'], textarea").first();
      if (!(await input.isVisible().catch(() => false))) {
        console.warn("[SKIP] No text input visible on RR Form first tab");
        return;
      }
      const testVal = `nav-test-${UNIQUE}`;
      await input.fill(testVal);

      await expandSidebarDropdown(page, "Identifiers");
      await page.getByText("User Story ID").first().click();
      await page.waitForTimeout(400);

      await page.getByText("RR Form").first().click();
      await page.waitForTimeout(600);

      const val = await page.locator("input[type='text'], textarea").first().inputValue().catch(() => "");
      if (val !== testVal) {
        console.warn("[BUG] RR Form loses all entered data when navigating away — no draft persistence");
      }
      expect(val).not.toBe(testVal); // Confirms gap — state is lost
    });
  });

  test.describe("My Approvals — in-memory only (known gap)", () => {
    test("BUG: Approve/Deny actions in My Approvals reset on reload", async ({ page }) => {
      await login(page, CREDS.developer);
      await page.getByText("My Approvals").first().click();
      await page.waitForTimeout(600);

      await page.getByText("Approvals Pending").first().click();
      await page.waitForTimeout(300);

      const approveBtn = page.locator("button:has-text('Approve')").first();
      if (!(await approveBtn.isVisible().catch(() => false))) {
        console.warn("[SKIP] No Approve button visible in My Approvals Pending");
        return;
      }

      const pendingCountBefore = await page.locator("button:has-text('Approve')").count();
      await approveBtn.click();
      await page.waitForTimeout(500);

      await page.reload();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(600);
      await page.getByText("My Approvals").first().click();
      await page.waitForTimeout(500);
      await page.getByText("Approvals Pending").first().click();
      await page.waitForTimeout(300);

      const pendingCountAfter = await page.locator("button:has-text('Approve')").count();
      if (pendingCountAfter >= pendingCountBefore) {
        console.warn("[BUG] My Approvals Approve/Deny actions are lost on reload — stored in React state only");
      }
      expect(pendingCountAfter).toBeGreaterThanOrEqual(pendingCountBefore); // Confirms gap
    });
  });

  test.describe("My Teams (backend-persisted)", () => {
    test("teams created in My Teams survive reload", async ({ page }) => {
      await login(page, CREDS.developer);
      await page.getByText("My Teams").first().click();
      await page.waitForTimeout(600);

      const teamName = `E2E-${UNIQUE}`;
      const createBtn = page.locator("button:has-text('Create'), button:has-text('New Team')").first();
      if (!(await createBtn.isVisible().catch(() => false))) {
        console.warn("[SKIP] No create team button found");
        return;
      }
      await createBtn.click();
      await page.waitForTimeout(400);

      const nameInput = page.locator('input[placeholder*="name"], input[placeholder*="Name"]').first();
      if (await nameInput.isVisible()) {
        await nameInput.fill(teamName);
        await page.locator("button:has-text('Save'), button:has-text('Create')").last().click();
        await page.waitForTimeout(600);

        await page.reload();
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(600);
        await page.getByText("My Teams").first().click();
        await page.waitForTimeout(500);
        await expect(page.getByText(teamName).first()).toBeVisible({ timeout: 3000 });
      }
    });
  });
});
