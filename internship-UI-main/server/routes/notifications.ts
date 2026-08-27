import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

const notifs = new Hono<{ Variables: { user: JWTPayload } }>();
notifs.use("*", requireAuth);

interface NotifRow {
  id: string;
  type: string;
  target_role: string;
  title: string;
  description: string;
  rr_id: string | null;
  read: number;
  created_at: number;
}

// GET /notifications
notifs.get("/", async (c) => {
  const user = c.get("user");
  const rows = await query<NotifRow>(
    "SELECT * FROM notifications WHERE target_role = ? ORDER BY created_at DESC",
    [user.role]
  );
  return c.json(rows.map(r => ({ ...r, read: r.read !== 0 })));
});

// PATCH /notifications/read-all — must be before /:id
notifs.patch("/read-all", async (c) => {
  const user = c.get("user");
  await query("UPDATE notifications SET read = 1 WHERE target_role = ?", [user.role]);
  return c.json({ ok: true });
});

// PATCH /notifications/:id — mark read/unread
notifs.patch("/:id", async (c) => {
  const user = c.get("user");
  const { read } = await c.req.json<{ read: boolean }>();
  await query(
    "UPDATE notifications SET read = ? WHERE id = ? AND target_role = ?",
    [read ? 1 : 0, c.req.param("id"), user.role]
  );
  return c.json({ ok: true });
});

// DELETE /notifications — clear all for role (must be before /:id)
notifs.delete("/", async (c) => {
  const user = c.get("user");
  await query("DELETE FROM notifications WHERE target_role = ?", [user.role]);
  return c.json({ ok: true });
});

// DELETE /notifications/:id — dismiss one
notifs.delete("/:id", async (c) => {
  const user = c.get("user");
  await query("DELETE FROM notifications WHERE id = ? AND target_role = ?", [c.req.param("id"), user.role]);
  return c.json({ ok: true });
});

export default notifs;
