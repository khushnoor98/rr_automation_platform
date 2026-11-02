import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

const chat = new Hono<{ Variables: { user: JWTPayload } }>();
chat.use("*", requireAuth);

interface MessageRow {
  id: string;
  rr_id: string;
  stage_id: string;
  from_role: string;
  text: string;
  timestamp: string;
  sender_id: string | null;
  sender_name: string | null;
  sender_role: string | null;
  created_at: string;
}

async function rrExists(id: string) {
  return (await query("SELECT id FROM rrs WHERE id = ?", [id])).length > 0;
}

// ── GET /rrs/:id/messages ─────────────────────────────────────────────────────

chat.get("/:id/messages", async (c) => {
  const id = c.req.param("id");
  if (!await rrExists(id)) return c.json({ error: "RR not found" }, 404);

  const rows = await query<MessageRow>(
    "SELECT * FROM chat_messages WHERE rr_id = ? ORDER BY created_at ASC, id ASC",
    [id]
  );
  return c.json(rows);
});

// ── POST /rrs/:id/messages ────────────────────────────────────────────────────

chat.post("/:id/messages", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  if (!await rrExists(id)) return c.json({ error: "RR not found" }, 404);

  const body = await c.req.json<{
    stage_id: string;
    from_role: "team" | "you";
    text: string;
    timestamp?: string;
  }>();

  if (!body.stage_id?.trim()) return c.json({ error: "stage_id is required" }, 400);
  if (!body.text?.trim())     return c.json({ error: "text is required" }, 400);
  if (body.from_role !== "team" && body.from_role !== "you")
    return c.json({ error: 'from_role must be "team" or "you"' }, 400);

  const msgId    = crypto.randomUUID();
  const timestamp = body.timestamp ?? new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  // from_role is a display-side concept (which bubble side to render); sender identity is
  // always derived from the verified token, never trusted from the request body.
  await query(
    "INSERT INTO chat_messages (id, rr_id, stage_id, from_role, text, timestamp, sender_id, sender_name, sender_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [msgId, id, body.stage_id.trim(), body.from_role, body.text.trim(), timestamp, user.userId, user.name, user.role]
  );

  const created = (await query<MessageRow>("SELECT * FROM chat_messages WHERE id = ?", [msgId]))[0];

  // Tell the other side, so nobody has to open this RR's chat to find out something was said.
  // A reviewer's message goes to the RR's developer side (its creator and the people listed on it);
  // a developer's message goes to the reviewing team of that stage (stage ids are the role names).
  // A failure here must never lose the message itself.
  try {
    const rr = (await query<{ created_by: string; display_id: string | null; title: string }>(
      "SELECT created_by, display_id, title FROM rrs WHERE id = ?", [id]
    ))[0];
    const title = `New message on ${rr?.display_id ?? rr?.title ?? "an RR"}`;
    const preview = body.text.trim().replace(/\s+/g, " ");
    const description = `${user.name}: ${preview.length > 140 ? preview.slice(0, 140) + "…" : preview}`;
    const insert = "INSERT INTO notifications (type, target_role, recipient_user_id, title, description, rr_id) VALUES ('message', ?, ?, ?, ?, ?)";
    if (body.from_role === "team") {
      const members = await query<{ user_id: string }>("SELECT DISTINCT user_id FROM rr_members WHERE rr_id = ? AND user_id IS NOT NULL", [id]);
      const recipients = new Set<string>([rr?.created_by, ...members.map((m) => m.user_id)].filter((u): u is string => !!u));
      recipients.delete(user.userId);
      for (const userId of recipients) await query(insert, [null, userId, title, description, id]);
    } else {
      await query(insert, [body.stage_id.trim(), null, title, description, id]);
    }
  } catch (err) {
    console.error("chat notification failed:", err);
  }

  return c.json(created, 201);
});

// ── DELETE /rrs/:id/messages/:msgId ──────────────────────────────────────────

chat.delete("/:id/messages/:msgId", async (c) => {
  const rrId  = c.req.param("id");
  const msgId = c.req.param("msgId");

  const row = await query("SELECT id FROM chat_messages WHERE id = ? AND rr_id = ?", [msgId, rrId]);
  if (!row[0]) return c.json({ error: "Message not found" }, 404);

  await query("DELETE FROM chat_messages WHERE id = ?", [msgId]);
  return c.json({ deleted: msgId });
});

export default chat;
