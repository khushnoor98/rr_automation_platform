import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, canApproveStage, type JWTPayload } from "../middleware/auth.ts";

const rrs = new Hono<{ Variables: { user: JWTPayload } }>();
rrs.use("*", requireAuth);

// ── Types ─────────────────────────────────────────────────────────────────────

interface RRRow {
  id: string;
  title: string;
  type: string;
  status: string;
  eta: string | null;
  completion: number;
  created_by: string | null;
  rr_team_member: string;
  last_edited_date: string | null;
  last_edited_by: string | null;
  created_date: string;
  regularised_by_tops: number;
  tops_reasoning: string;
  form_data: string;
}

interface MemberRow { role: string; email: string }
interface StageRow  { stage_id: string; status: string; updated_at: number | null; updated_by: string | null; flags: string; seq: number }

// ── Helpers ───────────────────────────────────────────────────────────────────

const DEFAULT_STAGES = ["privacy", "rr-team", "tops"];

async function createNotif(opts: {
  type: string; targetRole: string; title: string; description: string; rrId?: string;
}) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
  await query(
    "INSERT INTO notifications (id, type, target_role, title, description, rr_id, read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, unix_timestamp())",
    [id, opts.type, opts.targetRole, opts.title, opts.description, opts.rrId ?? null]
  );
}

async function membersForRR(rrId: string) {
  const rows = await query<MemberRow>("SELECT role, email FROM rr_members WHERE rr_id = ?", [rrId]);
  const out: Record<string, string[]> = { developers: [], leads: [], pdms: [] };
  for (const r of rows) {
    if (r.role === "developer") out.developers.push(r.email);
    else if (r.role === "lead")  out.leads.push(r.email);
    else if (r.role === "pdm")   out.pdms.push(r.email);
  }
  return out;
}

async function stagesForRR(rrId: string) {
  const rows = await query<StageRow>(
    "SELECT stage_id, status, updated_at, updated_by, flags, seq FROM rr_approval_stages WHERE rr_id = ? ORDER BY seq ASC",
    [rrId]
  );
  return rows.map((r) => ({ ...r, flags: JSON.parse(r.flags ?? "{}") }));
}

async function topsInfoForRR(rrId: string) {
  const rows = await query<{ cr_number: string; cr_executor: string; cr_presentation_date: string; planned_deployment: string }>(
    "SELECT cr_number, cr_executor, cr_presentation_date, planned_deployment FROM tops_deployment_info WHERE rr_id = ?",
    [rrId]
  );
  return rows[0];
}

async function enrichRR(row: RRRow) {
  return {
    ...row,
    regularised_by_tops: Number(row.regularised_by_tops) !== 0,
    form_data: JSON.parse(row.form_data ?? "{}"),
    members: await membersForRR(row.id),
    stages: await stagesForRR(row.id),
    tops_info: (await topsInfoForRR(row.id)) ?? null,
  };
}

async function initStages(rrId: string, stageIds: string[] = DEFAULT_STAGES) {
  for (let seq = 0; seq < stageIds.length; seq++) {
    const exists = (await query(
      "SELECT 1 FROM rr_approval_stages WHERE rr_id = ? AND stage_id = ?",
      [rrId, stageIds[seq]]
    )).length > 0;
    if (!exists) {
      await query(
        "INSERT INTO rr_approval_stages (rr_id, stage_id, status, flags, seq) VALUES (?, ?, ?, '{}', ?)",
        [rrId, stageIds[seq], seq === 0 ? "reviewing" : "pending", seq]
      );
    }
  }
}

// ── GET /rrs — list all ───────────────────────────────────────────────────────

rrs.get("/", async (c) => {
  const rows = await query<RRRow>("SELECT * FROM rrs ORDER BY created_at DESC");
  return c.json(await Promise.all(rows.map(enrichRR)));
});

// ── GET /rrs/:id — single RR ─────────────────────────────────────────────────

rrs.get("/:id", async (c) => {
  const rows = await query<RRRow>("SELECT * FROM rrs WHERE id = ?", [c.req.param("id")]);
  if (!rows[0]) return c.json({ error: "Not found" }, 404);
  return c.json(await enrichRR(rows[0]));
});

// ── POST /rrs — create ───────────────────────────────────────────────────────

rrs.post("/", async (c) => {
  const user = c.get("user") as { name: string };
  const body = await c.req.json<{
    title: string;
    type?: string;
    eta?: string;
    stageIds?: string[];
    members?: { developers?: string[]; leads?: string[]; pdms?: string[] };
  }>();

  if (!body.title?.trim()) return c.json({ error: "title is required" }, 400);

  const id  = `RR-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`;
  const now = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  await query(
    "INSERT INTO rrs (id, title, type, status, eta, created_by, created_date, last_edited_date, last_edited_by) VALUES (?, ?, ?, 'Unassigned', ?, ?, ?, ?, ?)",
    [id, body.title.trim(), body.type ?? "Standard RR", body.eta ?? null, user.name, now, now, user.name]
  );

  if (body.members) {
    for (const e of body.members.developers ?? []) await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, ?, ?)", [id, "developer", e]);
    for (const e of body.members.leads      ?? []) await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, ?, ?)", [id, "lead",      e]);
    for (const e of body.members.pdms       ?? []) await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, ?, ?)", [id, "pdm",       e]);
  }

  await initStages(id, body.stageIds ?? DEFAULT_STAGES);

  const created = (await query<RRRow>("SELECT * FROM rrs WHERE id = ?", [id]))[0];

  await Promise.all([
    createNotif({ type: "submission", targetRole: "rr-manager", title: `New RR submitted: ${id}`, description: `${user.name} has submitted a new release request awaiting assignment.`, rrId: id }),
    createNotif({ type: "submission", targetRole: "rr-team",    title: `New RR submitted: ${id}`, description: `A new release request is awaiting RR Team review and sign-off.`,      rrId: id }),
  ]);

  return c.json(await enrichRR(created), 201);
});

// ── PATCH /rrs/:id — update fields ───────────────────────────────────────────

rrs.patch("/:id", async (c) => {
  const user = c.get("user") as { name: string };
  const id   = c.req.param("id");
  const body = await c.req.json<{
    title?: string;
    type?: string;
    status?: string;
    eta?: string;
    completion?: number;
    rr_team_member?: string;
    regularised_by_tops?: boolean;
    tops_reasoning?: string;
    form_data?: Record<string, unknown>;
    members?: { developers?: string[]; leads?: string[]; pdms?: string[] };
  }>();

  const existing = await query("SELECT id FROM rrs WHERE id = ?", [id]);
  if (!existing[0]) return c.json({ error: "Not found" }, 404);

  const now = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  const allowed = ["title", "type", "status", "eta", "completion", "rr_team_member", "tops_reasoning"] as const;
  const sets: string[] = ["last_edited_date = ?", "last_edited_by = ?"];
  const vals: (string | number | boolean | null)[] = [now, user.name];

  for (const key of allowed) {
    if (body[key] !== undefined) { sets.push(`${key} = ?`); vals.push(body[key] as string | number); }
  }
  if (body.regularised_by_tops !== undefined) { sets.push("regularised_by_tops = ?"); vals.push(body.regularised_by_tops ? 1 : 0); }
  if (body.form_data            !== undefined) { sets.push("form_data = ?");           vals.push(JSON.stringify(body.form_data)); }

  await query(`UPDATE rrs SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);

  if (body.members) {
    await query("DELETE FROM rr_members WHERE rr_id = ?", [id]);
    for (const e of body.members.developers ?? []) await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, ?, ?)", [id, "developer", e]);
    for (const e of body.members.leads      ?? []) await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, ?, ?)", [id, "lead",      e]);
    for (const e of body.members.pdms       ?? []) await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, ?, ?)", [id, "pdm",       e]);
  }

  const updated = (await query<RRRow>("SELECT * FROM rrs WHERE id = ?", [id]))[0];
  return c.json(await enrichRR(updated));
});

// ── GET /rrs/:id/stages ───────────────────────────────────────────────────────

rrs.get("/:id/stages", async (c) => {
  const id = c.req.param("id");
  if (!(await query("SELECT id FROM rrs WHERE id = ?", [id]))[0]) return c.json({ error: "Not found" }, 404);
  return c.json(await stagesForRR(id));
});

// ── PATCH /rrs/:id/stages/:stageId ───────────────────────────────────────────

rrs.patch("/:id/stages/:stageId", async (c) => {
  const user    = c.get("user");
  const rrId    = c.req.param("id");
  const stageId = c.req.param("stageId");
  const body    = await c.req.json<{ status: string; flags?: Record<string, string> }>();

  const VALID = ["pending", "reviewing", "approved", "revise"];
  if (!VALID.includes(body.status)) return c.json({ error: `status must be one of: ${VALID.join(", ")}` }, 400);

  const stage = await query("SELECT stage_id FROM rr_approval_stages WHERE rr_id = ? AND stage_id = ?", [rrId, stageId]);
  if (!stage[0]) return c.json({ error: "Stage not found for this RR" }, 404);

  if (!canApproveStage(user.role, stageId)) return c.json({ error: "Forbidden" }, 403);

  const flagsJson = body.flags !== undefined ? JSON.stringify(body.flags) : undefined;
  const sets = ["status = ?", "updated_at = unix_timestamp()", "updated_by = ?"];
  const vals: (string | number | boolean | null)[] = [body.status, user.name];
  if (flagsJson !== undefined) { sets.push("flags = ?"); vals.push(flagsJson); }

  await query(`UPDATE rr_approval_stages SET ${sets.join(", ")} WHERE rr_id = ? AND stage_id = ?`, [...vals, rrId, stageId]);

  const stageLabel: Record<string, string> = { "rr-team": "RR Team", privacy: "Privacy", tops: "TOPs" };
  const label = stageLabel[stageId] ?? stageId;
  const notifPromises: Promise<void>[] = [];

  if (body.status === "reviewing" && ["rr-team", "privacy", "tops"].includes(stageId)) {
    notifPromises.push(createNotif({ type: "assignment", targetRole: stageId, title: `${rrId} assigned for ${label} review`, description: `This release request is now in your queue for review and sign-off.`, rrId }));
  } else if (body.status === "approved") {
    notifPromises.push(
      createNotif({ type: "approval", targetRole: "developer", title: `${rrId} approved by ${label}`, description: `The ${label} stage has been cleared. Check the dashboard for next steps.`, rrId }),
      createNotif({ type: "approval", targetRole: "pdm",       title: `${rrId} approved by ${label}`, description: `The ${label} stage has been cleared.`, rrId }),
    );
    if (stageId === "tops") {
      notifPromises.push(
        createNotif({ type: "deployment", targetRole: "rr-manager", title: `${rrId} cleared all stages`,     description: `All approval stages are complete. This RR is ready for deployment.`,         rrId }),
        createNotif({ type: "deployment", targetRole: "admin",      title: `${rrId} is deployment ready`,   description: `All approval stages cleared. Awaiting execution from the deployment team.`, rrId }),
      );
    }
  } else if (body.status === "revise") {
    notifPromises.push(
      createNotif({ type: "stage", targetRole: "developer", title: `${rrId} requires revision`, description: `${label} has requested changes to the release request.`, rrId }),
      createNotif({ type: "stage", targetRole: "pdm",       title: `${rrId} requires revision`, description: `${label} has requested changes to the release request.`, rrId }),
    );
  }

  await Promise.all(notifPromises);

  return c.json(await stagesForRR(rrId));
});

// ── DELETE /rrs/:id ───────────────────────────────────────────────────────────

rrs.delete("/:id", async (c) => {
  const id = c.req.param("id");
  if (!(await query("SELECT id FROM rrs WHERE id = ?", [id]))[0]) return c.json({ error: "Not found" }, 404);
  // Explicit cascades — Delta doesn't enforce ON DELETE CASCADE
  await query("DELETE FROM rr_members WHERE rr_id = ?",           [id]);
  await query("DELETE FROM rr_approval_stages WHERE rr_id = ?",   [id]);
  await query("DELETE FROM chat_messages WHERE rr_id = ?",        [id]);
  await query("DELETE FROM tops_deployment_info WHERE rr_id = ?", [id]);
  await query("DELETE FROM rrs WHERE id = ?",                     [id]);
  return c.json({ deleted: id });
});

export default rrs;
