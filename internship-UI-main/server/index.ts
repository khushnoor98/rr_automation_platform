import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { app } from "./app.ts";
import { initSchema, seedIfEmpty, migratePasswordsIfNeeded, ensureAdminUser, ensureMyApprovalsSeeded, ensureRRsSeeded, ensureChatSenderColumns, loadStageRolePermissions } from "./db/client.ts";
import { setDbReady } from "./db/ready.ts";

// Serve Vite-built frontend for local dev (Vercel CDN handles this in prod)
app.use("/*", serveStatic({ root: "dist" }));
app.use("/*", serveStatic({ path: "dist/index.html" }));

const PORT = Number(process.env.PORT ?? 3001);
serve({ fetch: app.fetch, port: PORT });
console.log(`✓ RR Portal server running on http://localhost:${PORT}`);

// Init DB after server is already listening so health checks pass immediately.
// On cold warehouse start this can take 2-5 minutes — retried up to 3 times.
setDbReady((async () => {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await initSchema();
      await seedIfEmpty();
      await migratePasswordsIfNeeded();
      await ensureAdminUser();
      await ensureMyApprovalsSeeded();
      await ensureRRsSeeded();
      await ensureChatSenderColumns();
      await loadStageRolePermissions();
      console.log("✓ Database ready");
      return;
    } catch (err) {
      console.error(`✗ DB init attempt ${attempt}/3:`, err);
      if (attempt < 3) await new Promise(r => setTimeout(r, 10_000));
    }
  }
  throw new Error("DB init failed after 3 attempts");
})());
