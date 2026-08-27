import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

// ── Outbound: impact / business / source approval requests ────────────────────

export const approvalRequestsRouter = new Hono<{ Variables: { user: JWTPayload } }>();
approvalRequestsRouter.use("*", requireAuth);

approvalRequestsRouter.get("/", async (c) => {
  const user = c.get("user");
  const { type, rr_id } = c.req.query();
  let sql = "SELECT * FROM approval_requests WHERE owner_id = ?";
  const params: (string | null)[] = [user.userId];
  if (type)  { sql += " AND type = ?";   params.push(type); }
  if (rr_id) { sql += " AND rr_id = ?";  params.push(rr_id); }
  sql += " ORDER BY created_at DESC";
  const rows = await query<{ id: string; type: string; rr_id: string | null; status: string; data: string; created_at: number }>(sql, params);
  return c.json(rows.map(r => ({ id: r.id, type: r.type, rr_id: r.rr_id, status: r.status, created_at: r.created_at, ...JSON.parse(r.data ?? "{}") })));
});

approvalRequestsRouter.post("/", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ type: string; rr_id?: string; status?: string; [k: string]: unknown }>();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  const { type, rr_id, status, ...rest } = body;
  await query(
    "INSERT INTO approval_requests (id, type, rr_id, owner_id, data, status, created_at) VALUES (?, ?, ?, ?, ?, ?, unix_timestamp())",
    [id, type, rr_id ?? null, user.userId, JSON.stringify(rest), status ?? "Pending"]
  );
  return c.json({ id, type, rr_id: rr_id ?? null, status: status ?? "Pending", ...rest }, 201);
});

approvalRequestsRouter.patch("/:id", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{ status?: string; [k: string]: unknown }>();
  const { status, ...rest } = body;
  const existing = await query<{ data: string; status: string }>(
    "SELECT data, status FROM approval_requests WHERE id = ? AND owner_id = ?",
    [c.req.param("id"), user.userId]
  );
  if (!existing[0]) return c.json({ error: "Not found" }, 404);
  const merged = { ...JSON.parse(existing[0].data ?? "{}"), ...rest };
  await query(
    "UPDATE approval_requests SET status = ?, data = ? WHERE id = ? AND owner_id = ?",
    [status ?? existing[0].status, JSON.stringify(merged), c.req.param("id"), user.userId]
  );
  return c.json({ ok: true });
});

approvalRequestsRouter.delete("/:id", async (c) => {
  const user = c.get("user");
  await query("DELETE FROM approval_requests WHERE id = ? AND owner_id = ?", [c.req.param("id"), user.userId]);
  return c.json({ ok: true });
});

// ── Inbound: My Approvals (owned databases, impact notifications, ARB) ────────

export const myApprovalsRouter = new Hono<{ Variables: { user: JWTPayload } }>();
myApprovalsRouter.use("*", requireAuth);

myApprovalsRouter.get("/", async (c) => {
  const user = c.get("user");

  const dbs = await query<{ id: string; path: string; description: string }>(
    "SELECT id, path, description FROM owned_databases WHERE owner_id = ? ORDER BY created_at ASC",
    [user.userId]
  );

  // Join to get all source requests for owned databases in one query
  type SARRow = { id: string; db_id: string; requested_by: string; rr_id: string | null; rr_title: string | null; justification: string | null; status: string; denial_reason: string | null; submitted_date: string | null; resolved_date: string | null };
  const allRequests = dbs.length === 0 ? [] : await query<SARRow>(
    "SELECT s.id, s.db_id, s.requested_by, s.rr_id, s.rr_title, s.justification, s.status, s.denial_reason, s.submitted_date, s.resolved_date FROM source_access_requests s JOIN owned_databases d ON s.db_id = d.id WHERE d.owner_id = ?",
    [user.userId]
  );

  const databases = dbs.map(db => ({
    path: db.path,
    description: db.description,
    requests: allRequests
      .filter(r => r.db_id === db.id)
      .map(r => ({
        id: r.id,
        requestedBy: r.requested_by,
        rrId: r.rr_id ?? "",
        rrTitle: r.rr_title ?? "",
        justification: r.justification ?? "",
        status: r.status as "pending" | "approved" | "denied",
        submittedDate: r.submitted_date ?? "",
        resolvedDate: r.resolved_date,
        denialReason: r.denial_reason,
      })),
  }));

  type ImpRow = { id: string; team: string; email: string; rr_id: string | null; rr_title: string | null; impact_description: string | null; notified_date: string | null; status: string; rejection_reason: string | null };
  const impactRows = await query<ImpRow>(
    "SELECT id, team, email, rr_id, rr_title, impact_description, notified_date, status, rejection_reason FROM impact_notifications WHERE owner_id = ? ORDER BY created_at ASC",
    [user.userId]
  );
  const impactNotifications = impactRows.map(r => ({
    id: r.id, team: r.team, email: r.email,
    rrId: r.rr_id ?? "", rrTitle: r.rr_title ?? "",
    impactDescription: r.impact_description ?? "",
    notifiedDate: r.notified_date ?? "",
    status: r.status as "pending" | "approved" | "rejected",
    rejectionReason: r.rejection_reason,
  }));

  type ArbRow = { id: string; rr_id: string | null; rr_title: string | null; meeting_iso: string | null; meeting_display_date: string | null; meeting_time: string | null; meeting_type: string | null; attendees: string | null; approved: number; rejected: number; rejection_reason: string | null; agenda: string | null };
  const arbRows = await query<ArbRow>(
    "SELECT id, rr_id, rr_title, meeting_iso, meeting_display_date, meeting_time, meeting_type, attendees, approved, rejected, rejection_reason, agenda FROM arb_meetings WHERE owner_id = ? ORDER BY created_at ASC",
    [user.userId]
  );
  const arbMeetings = arbRows.map(r => ({
    id: r.id,
    rrId: r.rr_id ?? "", rrTitle: r.rr_title ?? "",
    meetingIso: r.meeting_iso ?? "", meetingDisplayDate: r.meeting_display_date ?? "",
    meetingTime: r.meeting_time ?? "", meetingType: (r.meeting_type ?? "Virtual") as "Virtual" | "In-Person",
    attendees: JSON.parse(r.attendees ?? "[]") as string[],
    approved: r.approved !== 0, rejected: r.rejected !== 0,
    rejectionReason: r.rejection_reason, agenda: r.agenda,
  }));

  return c.json({ databases, impactNotifications, arbMeetings });
});

myApprovalsRouter.patch("/source-requests/:id", async (c) => {
  const body = await c.req.json<{ status: string; denial_reason?: string }>();
  const resolvedDate = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  await query(
    "UPDATE source_access_requests SET status = ?, denial_reason = ?, resolved_date = ? WHERE id = ?",
    [body.status, body.denial_reason ?? null, resolvedDate, c.req.param("id")]
  );
  return c.json({ ok: true });
});

myApprovalsRouter.patch("/impact/:id", async (c) => {
  const body = await c.req.json<{ status: string; rejection_reason?: string }>();
  await query(
    "UPDATE impact_notifications SET status = ?, rejection_reason = ? WHERE id = ?",
    [body.status, body.rejection_reason ?? null, c.req.param("id")]
  );
  return c.json({ ok: true });
});

myApprovalsRouter.patch("/arb/:id", async (c) => {
  const body = await c.req.json<{ approved?: boolean; rejected?: boolean; rejection_reason?: string }>();
  await query(
    "UPDATE arb_meetings SET approved = ?, rejected = ?, rejection_reason = ? WHERE id = ?",
    [body.approved ? 1 : 0, body.rejected ? 1 : 0, body.rejection_reason ?? null, c.req.param("id")]
  );
  return c.json({ ok: true });
});
