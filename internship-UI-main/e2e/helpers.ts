import { type Page, type BrowserContext, expect } from "@playwright/test";

export const CREDS = {
  developer:  { username: "developer",  password: "dev123"  },
  pdm:        { username: "pdm",        password: "pdm123"  },
  rrManager:  { username: "rr-manager", password: "mgr123"  },
  rrTeam:     { username: "rr-team",    password: "team123" },
  privacy:    { username: "privacy",    password: "priv123" },
  tops:       { username: "tops",       password: "tops123" },
};

// Use stored auth state (from globalSetup) rather than hitting the login API each time.
// Pass storageState to the browser context before navigating.
export async function loginAsRole(page: Page, role: keyof typeof CREDS) {
  await page.context().addInitScript(async () => {
    // handled by storageState — this is a no-op
  });
  // Load the stored auth state by navigating to the app (storage is already loaded via context)
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  // If the login screen is still showing, fall back to manual login
  const needsLogin = await page.locator('input[type="password"]').isVisible().catch(() => false);
  if (needsLogin) {
    await login(page, CREDS[role]);
  }
}

export async function login(page: Page, cred: { username: string; password: string }) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.fill('input[type="text"]', cred.username);
  await page.fill('input[type="password"]', cred.password);
  await page.click('button[type="submit"]');
  await expect(page.locator('input[type="password"]')).not.toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(400);
}

export async function logout(page: Page) {
  await page.evaluate(() => localStorage.removeItem("rr_token"));
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

// Stored-state login — use this in all non-auth tests to avoid hitting the rate limiter.
// The storageState must be loaded on the BrowserContext before the page navigates.
export function storageStatePath(role: keyof typeof CREDS): string {
  return `e2e/.auth/${role}.json`;
}

// Click the Tasks icon in the left icon rail (it's a div, not a button)
export async function goToTasks(page: Page) {
  await page.locator('[data-name="Icon Navigation"] [class*="cursor-pointer"]').nth(1).click();
  await page.waitForTimeout(500);
}

export async function goToDashboard(page: Page) {
  await page.locator('[data-name="Icon Navigation"] [class*="cursor-pointer"]').nth(0).click();
  await page.waitForTimeout(500);
}

// Expand a collapsible sidebar dropdown (Identifiers, Approvals) to reveal children
export async function expandSidebarDropdown(page: Page, parentLabel: string) {
  await page.getByText(parentLabel).first().click();
  await page.waitForTimeout(400);
}
