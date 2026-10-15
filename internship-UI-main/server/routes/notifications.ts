import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

const notifs = new Hono<{ Variables: { user: JWTPayload } }>();
notifs.use("*", requireAuth);

interface NotifRow {
  id: string;
  type: string;
  target_role: string | null;
  recipient_user_id: string | null;
  title: string;
  description: string;
  rr_id: string | null;
  read: boolean;
  created_at: string;
}

// A notification is "mine" if it's broadcast to my role, or (§8) targeted at me specifically —
// the Share Access flow's individual notifications, which target_role alone would never surface.

// GET /notifications
notifs.get("/", async (c) => {
  const user = c.get("user");
  const rows = await query<NotifRow>(
    "SELECT * FROM notifications WHERE target_role = ? OR recipient_user_id = ? ORDER BY created_at DESC",
    [user.role, user.userId]
  );
  return c.json(rows);
});

// PATCH /notifications/read-all — must be before /:id
notifs.patch("/read-all", async (c) => {
  const user = c.get("user");
  await query("UPDATE notifications SET read = TRUE WHERE target_role = ? OR recipient_user_id = ?", [user.role, user.userId]);
  return c.json({ ok: true });
});

// PATCH /notifications/:id — mark read/unread
notifs.patch("/:id", async (c) => {
  const user = c.get("user");
  const { read } = await c.req.json<{ read: boolean }>();
  await query(
    "UPDATE notifications SET read = ? WHERE id = ? AND (target_role = ? OR recipient_user_id = ?)",
    [read, c.req.param("id"), user.role, user.userId]
  );
  return c.json({ ok: true });
});

// DELETE /notifications — clear all for me (must be before /:id)
notifs.delete("/", async (c) => {
  const user = c.get("user");
  await query("DELETE FROM notifications WHERE target_role = ? OR recipient_user_id = ?", [user.role, user.userId]);
  return c.json({ ok: true });
});

// DELETE /notifications/:id — dismiss one
notifs.delete("/:id", async (c) => {
  const user = c.get("user");
  await query("DELETE FROM notifications WHERE id = ? AND (target_role = ? OR recipient_user_id = ?)", [c.req.param("id"), user.role, user.userId]);
  return c.json({ ok: true });
});

export default notifs;
