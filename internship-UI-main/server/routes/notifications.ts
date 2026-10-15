import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

const notifs = new Hono<{ Variables: { user: JWTPayload } }>();
notifs.use("*", requireAuth);

// A notification is "mine" if it's broadcast to my role, or (§8) targeted at me specifically —
// the Share Access flow's individual notifications, which target_role alone would never surface.
//
// Read / dismissed state is per user (notification_user_state, db/migrations/0006): a role
// broadcast is one `notifications` row seen by everyone in that role, so a flag on that row meant
// one person reading it, or clearing their list, changed it for every colleague. The legacy
// `notifications.read` column is no longer written or read.
const MINE = "(n.target_role = ? OR n.recipient_user_id = ?)";

// GET /notifications
notifs.get("/", async (c) => {
  const user = c.get("user");
  const rows = await query(
    `SELECT n.id, n.type, n.target_role, n.recipient_user_id, n.title, n.description, n.rr_id, n.created_at,
            COALESCE(s.read, FALSE) AS read
     FROM notifications n
     LEFT JOIN notification_user_state s ON s.notification_id = n.id AND s.user_id = ?
     WHERE ${MINE} AND COALESCE(s.dismissed, FALSE) = FALSE
     ORDER BY n.created_at DESC`,
    [user.userId, user.role, user.userId]
  );
  return c.json(rows);
});

// PATCH /notifications/read-all — must be before /:id
notifs.patch("/read-all", async (c) => {
  const user = c.get("user");
  await query(
    `INSERT INTO notification_user_state (notification_id, user_id, read)
     SELECT n.id, ?::uuid, TRUE FROM notifications n WHERE ${MINE}
     ON CONFLICT (notification_id, user_id) DO UPDATE SET read = TRUE`,
    [user.userId, user.role, user.userId]
  );
  return c.json({ ok: true });
});

// PATCH /notifications/:id — mark read/unread (for me only)
notifs.patch("/:id", async (c) => {
  const user = c.get("user");
  const { read } = await c.req.json<{ read: boolean }>();
  await query(
    `INSERT INTO notification_user_state (notification_id, user_id, read)
     SELECT n.id, ?::uuid, ?::boolean FROM notifications n WHERE n.id = ? AND ${MINE}
     ON CONFLICT (notification_id, user_id) DO UPDATE SET read = EXCLUDED.read`,
    [user.userId, read, c.req.param("id"), user.role, user.userId]
  );
  return c.json({ ok: true });
});

// DELETE /notifications — clear all for me (must be before /:id)
notifs.delete("/", async (c) => {
  const user = c.get("user");
  await query(
    `INSERT INTO notification_user_state (notification_id, user_id, dismissed)
     SELECT n.id, ?::uuid, TRUE FROM notifications n WHERE ${MINE}
     ON CONFLICT (notification_id, user_id) DO UPDATE SET dismissed = TRUE`,
    [user.userId, user.role, user.userId]
  );
  return c.json({ ok: true });
});

// DELETE /notifications/:id — dismiss one, for me only
notifs.delete("/:id", async (c) => {
  const user = c.get("user");
  await query(
    `INSERT INTO notification_user_state (notification_id, user_id, dismissed)
     SELECT n.id, ?::uuid, TRUE FROM notifications n WHERE n.id = ? AND ${MINE}
     ON CONFLICT (notification_id, user_id) DO UPDATE SET dismissed = TRUE`,
    [user.userId, c.req.param("id"), user.role, user.userId]
  );
  return c.json({ ok: true });
});

export default notifs;
