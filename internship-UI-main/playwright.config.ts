import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false, // sequential — shared server state
  retries: 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      // index.ts directly (not npm start / dist) so ../.env — and its JWT_SECRET — is loaded
      command: "cd server && E2E=1 node --experimental-strip-types --env-file-if-exists=../.env index.ts",
      url: "http://localhost:3001/health",
      reuseExistingServer: true,
      timeout: 15000,
    },
    {
      command: "npm run dev",
      url: "http://localhost:5173",
      reuseExistingServer: true,
      timeout: 15000,
    },
  ],
});
