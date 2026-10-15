import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

const arb = new Hono<{ Variables: { user: JWTPayload } }>();
arb.use("*", requireAuth);

arb.get("/", async (c) => {
  const user = c.get("user") as { userId: string };
  // data is JSONB now — pg parses it into a real object automatically, no JSON.parse needed.
  const rows = await query<{ data: Record<string, unknown> }>("SELECT data FROM arb_numbers WHERE owner_id = ?", [user.userId]);
  return c.json(rows[0]?.data ?? {});
});

arb.put("/", async (c) => {
  const user = c.get("user") as { userId: string };
  const body = await c.req.json();
  const data = JSON.stringify(body);

  // Upsert — check-then-insert pattern
  const exists = (await query("SELECT 1 FROM arb_numbers WHERE owner_id = ?", [user.userId])).length > 0;
  if (exists) {
    await query("UPDATE arb_numbers SET data = ?, updated_at = now() WHERE owner_id = ?", [data, user.userId]);
  } else {
    await query("INSERT INTO arb_numbers (owner_id, data, updated_at) VALUES (?, ?, now())", [user.userId, data]);
  }
  return c.json(body);
});

export default arb;
