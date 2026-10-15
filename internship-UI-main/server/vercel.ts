// Vercel entry point — exported as a Fetch-API handler bundled into api/handler.mjs
import { app } from "./app.ts";
import { setDbReady } from "./db/ready.ts";
import { initSchema, seedIfEmpty, migratePasswordsIfNeeded, ensureAdminUser, ensureMyApprovalsSeeded, ensureRRsSeeded, ensureChatSenderColumns } from "./db/client.ts";

// ponytail: single init call per cold start; warm instances skip this via the promise cache in ready.ts
setDbReady((async () => {
  await initSchema();
  await seedIfEmpty();
  await migratePasswordsIfNeeded();
  await ensureAdminUser();
  await ensureMyApprovalsSeeded();
  await ensureRRsSeeded();
  await ensureChatSenderColumns();
})());

// Named `fetch` export, not `export default` — Vercel's Node runtime otherwise mistakes
// this for a legacy `(req, res) => void` handler and silently drops the returned Response,
// hanging every request indefinitely.
export const fetch = app.fetch;
