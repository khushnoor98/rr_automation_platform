import { chromium, type FullConfig } from "@playwright/test";
import { CREDS } from "./helpers";
import fs from "fs";

// Log in once per role and save storage state. Tests reuse these instead of
// calling the login API on every test, staying well under the rate limit.
export default async function globalSetup(_config: FullConfig) {
  const browser = await chromium.launch();
  const stateDir = "e2e/.auth";
  fs.mkdirSync(stateDir, { recursive: true });

  for (const [role, cred] of Object.entries(CREDS)) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto("http://localhost:5173");
    await page.waitForLoadState("networkidle");
    await page.fill('input[type="text"]', cred.username);
    await page.fill('input[type="password"]', cred.password);
    // Retry: /health passes before the DB is ready, so early logins 503 ("Server initializing").
    // Never save state without a confirmed login — a silently-empty/stale file breaks every spec.
    for (let attempt = 1; ; attempt++) {
      await page.click('button[type="submit"]');
      try {
        await page.waitForSelector('input[type="password"]', { state: "hidden", timeout: 3000 });
        break;
      } catch {
        if (attempt >= 20) throw new Error(`global-setup: login as ${cred.username} never succeeded`);
        await page.waitForTimeout(2000);
      }
    }
    await ctx.storageState({ path: `${stateDir}/${role}.json` });
    await ctx.close();
  }

  await browser.close();
}
