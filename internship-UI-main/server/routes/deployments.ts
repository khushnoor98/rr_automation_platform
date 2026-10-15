import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { query } from "../db/client.ts";
import { requireAuth, canApproveStage, type JWTPayload } from "../middleware/auth.ts";

// Process steps 13-13c (docs/RR_PROCESS_MAP.md): once an RR's approvals are all in, TOPs marks it
// deployed, then five follow-up stages run in order, each owned by a role (stage_role_permissions,
// db/migrations/0001): pipeline verification (RR Team) -> entity linking (Data Engineer) ->
// data dictionary (PDM) -> validation (RR Team) -> close (RR Team). Tables already exist:
// rr_live_tracker, rr_deployment_stages, rr_deployment_transitions.
const deployments = new Hono<{ Variables: { user: JWTPayload } }>();
deployments.use("*", requireAuth);

export const DEPLOYMENT_STAGES = [
  "pipeline_verification", "entity_linking", "catalog_data_dictionary", "validation", "close",
] as const;
type StageId = (typeof DEPLOYMENT_STAGES)[number];

interface StageJson {
  stage_id: StageId; status: "pending" | "in_progress" | "done"; seq: number;
  updated_at: string | null; updated_by_name: string | null;
}
interface ListRow {
  id: string; display_id: string | null; title: string; rr_type: string;
  state: string; went_live_at: string | null; stages: StageJson[];
}

async function notifyStageOwners(rrId: string, displayId: string, stageId: StageId) {
  const owners = await query<{ role: string }>(
    "SELECT role FROM stage_role_permissions WHERE stage_id = ? AND role <> 'admin'", [stageId]
  );
  for (const o of owners) {
    await query(
      `INSERT INTO notifications (type, target_role, title, description, rr_id) VALUES ('stage', ?, ?, ?, ?)`,
      [o.role, `${displayId}: your turn — ${stageId.replace(/_/g, " ")}`,
       `${displayId} is waiting on the "${stageId.replace(/_/g, " ")}" post-deployment step.`, rrId]
    );
  }
}

// GET /deployments — every RR that is ready to deploy, being followed up, or closed, with its
// five stages and (per stage) whether the caller may act on it right now.
deployments.get("/", async (c) => {
  const user = c.get("user");
  const rows = await query<ListRow>(
    `SELECT r.id, r.display_id, r.title, r.rr_type, st.state,
            (SELECT lt.went_live_at FROM rr_live_tracker lt WHERE lt.rr_id = r.id ORDER BY lt.went_live_at DESC LIMIT 1) AS went_live_at,
            COALESCE((
              SELECT json_agg(json_build_object(
                'stage_id', d.stage_id, 'status', d.status, 'seq', d.seq,
                'updated_at', d.updated_at, 'updated_by_name', u.name) ORDER BY d.seq)
              FROM rr_deployment_stages d LEFT JOIN users u ON u.id = d.updated_by
              WHERE d.rr_id = r.id
            ), '[]') AS stages
     FROM rrs r JOIN rr_current_state st ON st.rr_id = r.id
     WHERE st.state IN ('completed', 'in_deployment_followup', 'closed')
     ORDER BY CASE st.state WHEN 'in_deployment_followup' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, r.created_at DESC`
  );
  return c.json(rows.map((r) => ({
    ...r,
    can_mark_deployed: r.state === "completed" && canApproveStage(user.role, "tops"),
    stages: r.stages.map((s) => ({ ...s, can_act: s.status === "in_progress" && canApproveStage(user.role, s.stage_id) })),
  })));
});

// POST /deployments/:rrId/start — TOPs (or admin) marks an approved RR deployed.
deployments.post("/:rrId/start", async (c) => {
  const user = c.get("user");
  const rrId = c.req.param("rrId");
  if (!canApproveStage(user.role, "tops")) return c.json({ error: "Only TOPs can mark an RR deployed" }, 403);

  const rr = (await query<{ display_id: string | null; state: string | null }>(
    `SELECT r.display_id, st.state FROM rrs r LEFT JOIN rr_current_state st ON st.rr_id = r.id WHERE r.id = ?`, [rrId]
  ))[0];
  if (!rr) return c.json({ error: "Not found" }, 404);
  if (rr.state !== "completed") return c.json({ error: `RR is ${rr.state ?? "not submitted"} — all approvals must be approved first` }, 409);

  await query("INSERT INTO rr_live_tracker (rr_id, status, went_live_at) VALUES (?, 'live', now())", [rrId]);
  for (let seq = 0; seq < DEPLOYMENT_STAGES.length; seq++) {
    await query(
      "INSERT INTO rr_deployment_stages (rr_id, stage_id, status, seq, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, now())",
      [rrId, DEPLOYMENT_STAGES[seq], seq === 0 ? "in_progress" : "pending", seq, user.userId]
    );
  }
  await query(
    "INSERT INTO rr_deployment_transitions (rr_id, stage_id, from_status, to_status, detail, actor_id) VALUES (?, ?, NULL, 'in_progress', 'marked deployed', ?)",
    [rrId, DEPLOYMENT_STAGES[0], user.userId]
  );
  await query("UPDATE rr_current_state SET state = 'in_deployment_followup', updated_at = now() WHERE rr_id = ?", [rrId]);
  await query("UPDATE rrs SET status = 'in_deployment_followup' WHERE id = ?", [rrId]);
  await notifyStageOwners(rrId, rr.display_id ?? "RR", DEPLOYMENT_STAGES[0]);
  return c.json({ ok: true });
});

// PATCH /deployments/:rrId/stages/:stageId — the owning role finishes its step; the next one opens.
deployments.patch("/:rrId/stages/:stageId", zValidator("json", z.object({ detail: z.string().trim().max(500).optional() })), async (c) => {
  const user = c.get("user");
  const rrId = c.req.param("rrId");
  const stageId = c.req.param("stageId") as StageId;
  const { detail } = c.req.valid("json");

  if (!DEPLOYMENT_STAGES.includes(stageId)) return c.json({ error: `Unknown stage ${stageId}` }, 400);
  if (!canApproveStage(user.role, stageId)) return c.json({ error: `Your role can't complete ${stageId.replace(/_/g, " ")}` }, 403);

  const stage = (await query<{ status: string; seq: number }>(
    "SELECT status, seq FROM rr_deployment_stages WHERE rr_id = ? AND stage_id = ?", [rrId, stageId]
  ))[0];
  if (!stage) return c.json({ error: "This RR has no deployment follow-up yet" }, 404);
  if (stage.status !== "in_progress") return c.json({ error: `Stage is ${stage.status}, not in progress` }, 409);

  await query(
    "UPDATE rr_deployment_stages SET status = 'done', updated_by = ?, updated_at = now() WHERE rr_id = ? AND stage_id = ?",
    [user.userId, rrId, stageId]
  );
  await query(
    "INSERT INTO rr_deployment_transitions (rr_id, stage_id, from_status, to_status, detail, actor_id) VALUES (?, ?, 'in_progress', 'done', ?, ?)",
    [rrId, stageId, detail ?? null, user.userId]
  );

  const displayId = (await query<{ display_id: string | null }>("SELECT display_id FROM rrs WHERE id = ?", [rrId]))[0]?.display_id ?? "RR";
  const next = DEPLOYMENT_STAGES[stage.seq + 1];
  if (next) {
    await query(
      "UPDATE rr_deployment_stages SET status = 'in_progress', updated_at = now() WHERE rr_id = ? AND stage_id = ?", [rrId, next]
    );
    await query(
      "INSERT INTO rr_deployment_transitions (rr_id, stage_id, from_status, to_status, detail, actor_id) VALUES (?, ?, 'pending', 'in_progress', 'previous stage done', ?)",
      [rrId, next, user.userId]
    );
    await notifyStageOwners(rrId, displayId, next);
  } else {
    await query("UPDATE rr_current_state SET state = 'closed', updated_at = now() WHERE rr_id = ?", [rrId]);
    await query("UPDATE rrs SET status = 'closed' WHERE id = ?", [rrId]);
    await query(
      `INSERT INTO notifications (type, target_role, title, description, rr_id) VALUES ('deployment', 'developer', ?, ?, ?), ('deployment', 'pdm', ?, ?, ?)`,
      [`${displayId} closed`, `${displayId} has finished all post-deployment steps.`, rrId,
       `${displayId} closed`, `${displayId} has finished all post-deployment steps.`, rrId]
    );
  }
  return c.json({ ok: true, next: next ?? null });
});

export default deployments;
