import { test, expect } from "@playwright/test";
import { login, CREDS, goToTasks } from "./helpers";

// Repro: switch RRs on the dashboard, then open RR Form — it must show the
// newly selected RR's data, not the previous one's (or a blank form).
// The backend takes seconds per request, so wait on field content, not timers.
test("RR Form follows the RR switched on the dashboard", async ({ page }) => {
  await login(page, CREDS.developer);
  await goToTasks(page);

  async function selectRR(id: string) {
    await page.locator("button", { hasText: /^RR-2026-/ }).first().click();
    await page.locator("button", { hasText: id }).last().click();
    await page.waitForTimeout(300);
  }

  async function openFormAndReadAreaPath(): Promise<string> {
    await page.locator("text=RR Form").first().click();
    const areaPath = page.locator('input[placeholder*="Project"]');
    await expect(areaPath).not.toHaveValue("", { timeout: 15000 });
    return areaPath.inputValue();
  }

  await selectRR("RR-2026-303");
  const a = await openFormAndReadAreaPath();
  console.log("AREA PATH FOR 303:", a);

  await goToTasks(page);
  await selectRR("RR-2026-304");
  await page.locator("text=RR Form").first().click();
  // Field must end up as 304's value — not stay on 303's
  const title = page.locator('input[placeholder*="task title"]');
  await expect(title).toHaveValue(/Migrate customer transactions/, { timeout: 15000 });
});
