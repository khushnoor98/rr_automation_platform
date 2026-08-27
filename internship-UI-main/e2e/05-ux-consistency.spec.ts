import { test, expect } from "@playwright/test";
import { login, CREDS, goToTasks, expandSidebarDropdown } from "./helpers";

test.describe("UX consistency", () => {
  test.describe("RR Dashboard (developer)", () => {
    test("Create New RR button navigates to RR Form", async ({ page }) => {
      await login(page, CREDS.developer);
      await page.locator("button:has-text('Create New RR'), button:has-text('New RR')").first().click();
      await page.waitForTimeout(600);
      await expect(page.getByText("Task Details").first()).toBeVisible({ timeout: 3000 });
    });

    test("RR selector shows RR IDs with status pills", async ({ page }) => {
      await login(page, CREDS.developer);
      await expect(page.getByText("RR-").first()).toBeVisible({ timeout: 5000 });
    });

    test("Stats cards visible (Status, ETA, Completion)", async ({ page }) => {
      await login(page, CREDS.developer);
      await expect(page.getByText("STATUS").or(page.getByText("Status")).first()).toBeVisible({ timeout: 5000 });
      await expect(page.getByText("ETA").first()).toBeVisible();
      await expect(page.getByText("COMPLETION").or(page.getByText("Completion")).first()).toBeVisible();
    });

    test("Normal/Minor/Bug Fix RR type switcher is visible on dashboard", async ({ page }) => {
      await login(page, CREDS.developer);
      await expect(page.getByText("Normal RR").first()).toBeVisible({ timeout: 5000 });
      await expect(page.getByText("Minor RR").first()).toBeVisible();
      await expect(page.getByText("Bug Fix").first()).toBeVisible();
    });
  });

  test.describe("RR Document lock gate", () => {
    test("developer cannot access RR Document before RR Form approval", async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await page.getByText("RR Document").first().click();
      await page.waitForTimeout(600);
      await expect(page.getByText("Document locked").or(page.getByText("locked"))).toBeVisible({ timeout: 5000 });
    });

    test("rr-team can access RR Document without lock", async ({ page }) => {
      await login(page, CREDS.rrTeam);
      const tasksIcon = page.locator('[data-name="Icon Navigation"] [class*="cursor-pointer"]').nth(1);
      if (await tasksIcon.isVisible()) await tasksIcon.click();
      await page.waitForTimeout(500);
      await page.getByText("RR Document").first().click();
      await page.waitForTimeout(600);
      const locked = await page.getByText("Document locked").isVisible().catch(() => false);
      expect(locked).toBe(false);
    });

    test("privacy role can access RR Document in reviewer mode", async ({ page }) => {
      await login(page, CREDS.privacy);
      const tasksIcon = page.locator('[data-name="Icon Navigation"] [class*="cursor-pointer"]').nth(1);
      if (await tasksIcon.isVisible()) await tasksIcon.click();
      await page.waitForTimeout(500);
      await page.getByText("RR Document").first().click();
      await page.waitForTimeout(600);
      const locked = await page.getByText("Document locked").isVisible().catch(() => false);
      expect(locked).toBe(false);
    });

    test("tops role can access RR Document in reviewer mode", async ({ page }) => {
      await login(page, CREDS.tops);
      const tasksIcon = page.locator('[data-name="Icon Navigation"] [class*="cursor-pointer"]').nth(1);
      if (await tasksIcon.isVisible()) await tasksIcon.click();
      await page.waitForTimeout(500);
      await page.getByText("RR Document").first().click();
      await page.waitForTimeout(600);
      const locked = await page.getByText("Document locked").isVisible().catch(() => false);
      expect(locked).toBe(false);
    });
  });

  test.describe("Side-by-side split view", () => {
    test("Side by side toggle is available on RR Form", async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await page.getByText("RR Form").first().click();
      await page.waitForTimeout(600);
      await expect(page.getByText("Side by side").first()).toBeVisible({ timeout: 5000 });
    });
  });

  test.describe("RR Form completeness", () => {
    test("RR Form has all expected tab sections", async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await page.getByText("RR Form").first().click();
      await page.waitForTimeout(800);
      const tabs = ["Task Details", "Use Cases", "Deployment", "Related Work", "Business Info", "Delivery", "Efforts"];
      for (const tab of tabs) {
        await expect(page.getByText(tab).first()).toBeVisible({ timeout: 5000 });
      }
    });
  });

  test.describe("RR Manager views", () => {
    test("RR Status page loads with table and pagination", async ({ page }) => {
      await login(page, CREDS.rrManager);
      await page.getByText("RR Status").first().click();
      await page.waitForTimeout(500);
      await expect(page.getByText("Showing").first()).toBeVisible({ timeout: 5000 });
    });

    test("Release Pipeline page loads", async ({ page }) => {
      await login(page, CREDS.rrManager);
      await page.getByText("Release Pipeline").first().click();
      await page.waitForTimeout(500);
      await expect(page.getByRole("heading", { name: "Release Pipeline" })).toBeVisible({ timeout: 5000 });
    });
  });

  test.describe("ARB Number — Attachments tab", () => {
    test.beforeEach(async ({ page }) => {
      await login(page, CREDS.developer);
      await goToTasks(page);
      await expandSidebarDropdown(page, "Identifiers");
      await page.getByText("ARB Number").first().click();
      await page.waitForTimeout(600);
    });

    test("Attachments tab shows DFD upload zone", async ({ page }) => {
      await page.getByText("Attachments").first().click();
      await page.waitForTimeout(300);
      await expect(page.getByText("Data Flow Diagram").first()).toBeVisible({ timeout: 3000 });
      await expect(page.getByText("Drop your DFD here").first()).toBeVisible();
    });

    test("Queue Analysis table has all expected rows", async ({ page }) => {
      await page.getByText("Attachments").first().click();
      await page.waitForTimeout(300);
      await expect(page.getByText("Queue Analysis").first()).toBeVisible({ timeout: 3000 });
      await expect(page.getByText("Queue Name").first()).toBeVisible();
      await expect(page.getByText("Available Memory").first()).toBeVisible();
      await expect(page.getByText("Executors").first()).toBeVisible();
    });

    test("Overhead rows are pre-filled", async ({ page }) => {
      await page.getByText("Attachments").first().click();
      await page.waitForTimeout(300);
      await expect(page.getByText("10 % of Executor Memory/354 MB whichever is max").first()).toBeVisible({ timeout: 3000 });
      await expect(page.getByText("10 % of Driver Memory/354 MB whichever is max").first()).toBeVisible();
    });

    test("BUG: DFD file upload is not persisted — lost on reload", async ({ page }) => {
      await page.getByText("Attachments").first().click();
      await page.waitForTimeout(300);
      const fileInput = page.locator('input[type="file"]');
      if (await fileInput.count() > 0) {
        await fileInput.setInputFiles({
          name: "test-dfd.png",
          mimeType: "image/png",
          buffer: Buffer.from("fake-png"),
        });
        await page.waitForTimeout(400);
        const fileShown = await page.getByText("test-dfd.png").isVisible().catch(() => false);
        if (fileShown) {
          await page.reload();
          await page.waitForLoadState("networkidle");
          await page.waitForTimeout(600);
          await goToTasks(page);
          await expandSidebarDropdown(page, "Identifiers");
          await page.getByText("ARB Number").first().click();
          await page.waitForTimeout(500);
          await page.getByText("Attachments").first().click();
          await page.waitForTimeout(300);
          const stillShown = await page.getByText("test-dfd.png").isVisible().catch(() => false);
          if (!stillShown) {
            console.warn("[BUG] DFD file upload is not persisted — file info is stored in React state only");
          }
          expect(stillShown).toBe(false); // PASSES — confirms the gap
        }
      }
    });
  });

  test.describe("My Approvals page tabs", () => {
    test("My Approvals has 3 tabs — Tables Owned, Approvals Pending, Approvals Given", async ({ page }) => {
      await login(page, CREDS.developer);
      await page.getByText("My Approvals").first().click();
      await page.waitForTimeout(600);
      await expect(page.getByText("Tables Owned").first()).toBeVisible({ timeout: 3000 });
      await expect(page.getByText("Approvals Pending").first()).toBeVisible();
      await expect(page.getByText("Approvals Given").first()).toBeVisible();
    });

    test("Deny action requires a reason (DenyReasonModal)", async ({ page }) => {
      await login(page, CREDS.developer);
      await page.getByText("My Approvals").first().click();
      await page.waitForTimeout(500);
      await page.getByText("Approvals Pending").first().click();
      await page.waitForTimeout(300);
      const denyBtn = page.locator("button:has-text('Deny')").first();
      if (await denyBtn.isVisible().catch(() => false)) {
        await denyBtn.click();
        await page.waitForTimeout(400);
        // Deny reason modal should appear
        await expect(page.getByText("reason").or(page.getByText("Reason")).first()).toBeVisible({ timeout: 3000 });
      }
    });
  });
});
