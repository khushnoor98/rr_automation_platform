import { Hono } from "hono";
import { createHash } from "node:crypto";
import { query } from "../db/client.ts";
import { allocateNumber, markUsed } from "../db/ids.ts";
import { requireAuth, canApproveStage, type JWTPayload } from "../middleware/auth.ts";
import { getAppServiceToken } from "../lib/databricksAuth.ts";
import { refreshProjection } from "../lib/projectSamples.ts";
import { SAMPLE_FIELD_KEYS, DICT_FIELD_KEYS } from "../../shared/pii.ts";
import { maskDocumentFields, MASKING_REPORT_KEY, type FieldMaskReport } from "../lib/maskDocument.ts";
import { parseStageDetail } from "../lib/stageDetail.ts";

const AGENT_APP_URL = (process.env.AGENT_APP_URL ?? "http://localhost:8000").replace(/\/$/, "");

const rrs = new Hono<{ Variables: { user: JWTPayload } }>();
rrs.use("*", requireAuth);

// ── Types ─────────────────────────────────────────────────────────────────────

interface RRRow {
  id: string;
  display_id: string | null;
  title: string;
  rr_type: string;
  status: string;
  area_path: string | null;
  iteration: string | null;
  user_story_id: string | null;
  feature_id: string | null;
  task_id: string | null;
  arb_number: string | null;
  deployment_type: string | null;
  deployment_reasoning: string | null;
  business_vertical: string | null;
  platform: string | null;
  eta: string | null;
  eta_change_reason: string | null;
  created_by: string;
  rr_team_member: string | null;
  created_at: string;
  last_edited_by: string | null;
  last_edited_at: string;
  regularised_by_tops: boolean;
  tops_reasoning: string | null;
  parent_rr_id: string | null;
  parent_business_use_case: string | null;
  est_dev_effort_hours: number | null;
  est_release_effort_hours: number | null;
  actual_dev_effort_hours: number | null;
  actual_release_effort_hours: number | null;
  original_estimate_hours: number | null;
  remaining_hours: number | null;
  completed_hours: number | null;
}

interface StageRow  { stage_id: string; status: string; updated_at: string | null; updated_by: string | null; seq: number; latest_detail: string | null }

interface SummaryRow {
  id: string; rr_id: string; version: number; summary_text: string; source_content_hash: string;
  generated_by: string; generated_at: string;
  status: "pending_signoff" | "approved" | "rejected" | "stale";
  signed_off_by: string | null; signed_off_at: string | null; rejection_reason: string | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Fixed 2026-09-20 — was ["privacy","rr-team","tops"], confirmed backwards against the real
// process (RR_PROCESS_MAP.md §6.2): RR Team reviews first, then Privacy, then TOPs.
const DEFAULT_STAGES = ["rr-team", "privacy", "tops"];

// §8: membership-aware. admin/rr-manager/rr-team oversee every RR by design; the creator
// can always modify their own; anyone listed in rr_members with a resolved user_id also can.
export async function canModifyRR(user: JWTPayload, rrId: string, createdBy: string): Promise<boolean> {
  if (["admin", "rr-manager", "rr-team"].includes(user.role)) return true;
  if (user.userId === createdBy) return true;
  const member = await query("SELECT 1 FROM rr_members WHERE rr_id = ? AND user_id = ?", [rrId, user.userId]);
  return member.length > 0;
}

async function createNotif(opts: {
  type: string; targetRole: string; title: string; description: string; rrId?: string;
}) {
  await query(
    "INSERT INTO notifications (type, target_role, title, description, rr_id) VALUES (?, ?, ?, ?, ?)",
    [opts.type, opts.targetRole, opts.title, opts.description, opts.rrId ?? null]
  );
}

// §8: resolves user_id by matching email against users.email at write time — NULL (and
// therefore "invite pending", per §8) if no account with that email exists yet.
async function insertMember(rrId: string, role: string, email: string) {
  const match = await query<{ id: string }>("SELECT id FROM users WHERE lower(email) = lower(?)", [email]);
  await query(
    "INSERT INTO rr_members (rr_id, role, email, user_id) VALUES (?, ?, ?, ?)",
    [rrId, role, email, match[0]?.id ?? null]
  );
}

// Returns plain email strings — every current consumer (TeamPanel, toDashboardItem,
// §14: flags no longer live on rr_approval_stages itself (that column doesn't exist in the
// new schema) — derived from the latest rr_stage_transitions.detail for that stage instead.
async function stagesForRR(rrId: string) {
  const rows = await query<StageRow>(
    `SELECT s.stage_id, s.status, s.updated_at, s.updated_by, s.seq,
       (SELECT detail FROM rr_stage_transitions t
        WHERE t.rr_id = s.rr_id AND t.stage_id = s.stage_id
        ORDER BY t.created_at DESC LIMIT 1) AS latest_detail
     FROM rr_approval_stages s WHERE s.rr_id = ? ORDER BY s.seq ASC`,
    [rrId]
  );
  return rows.map((r) => {
    const { flags, responses, snapshot } = parseStageDetail(r.latest_detail);
    return { stage_id: r.stage_id, status: r.status, updated_at: r.updated_at, updated_by: r.updated_by, seq: r.seq, flags, responses, snapshot };
  });
}

async function replaceUseCases(rrId: string, descriptions: string[]) {
  await query("DELETE FROM rr_use_cases WHERE rr_id = ?", [rrId]);
  let order = 0;
  for (const description of descriptions) {
    if (!description.trim()) continue;
    await query(
      "INSERT INTO rr_use_cases (rr_id, row_order, description) VALUES (?, ?, ?)",
      [rrId, order++, description.trim()]
    );
  }
}

// Related Work tab — "Add Link" list. Same replace-all-on-save pattern as use_cases above.
async function replaceRelatedLinks(rrId: string, links: { url: string; comment?: string }[]) {
  await query("DELETE FROM rr_related_links WHERE rr_id = ?", [rrId]);
  let order = 0;
  for (const link of links) {
    if (!link.url?.trim()) continue;
    await query(
      "INSERT INTO rr_related_links (rr_id, row_order, url, comment) VALUES (?, ?, ?, ?)",
      [rrId, order++, link.url.trim(), link.comment?.trim() || null]
    );
  }
}

// Related Work tab — "Add User Stories — Parent" / "Link Tasks to Parent" lists. One table,
// discriminated by link_type, collapsing what used to be two divergent shapes (see
// LAKEBASE_SCHEMA.md §3) — replace-all is scoped to the given link_type only, so saving one
// list never clobbers the other.
async function replaceWorkItemLinks(
  rrId: string, linkType: "user_story" | "child_task", links: { workItemId: string; comment?: string }[]
) {
  await query("DELETE FROM rr_work_item_links WHERE rr_id = ? AND link_type = ?", [rrId, linkType]);
  let order = 0;
  for (const link of links) {
    if (!link.workItemId?.trim()) continue;
    await query(
      "INSERT INTO rr_work_item_links (rr_id, link_type, row_order, work_item_id, comment) VALUES (?, ?, ?, ?, ?)",
      [rrId, linkType, order++, link.workItemId.trim(), link.comment?.trim() || null]
    );
  }
}

// ── Enriched read path — one query, not one-per-row ──────────────────────────
//
// Previously: enrichRR() issued 9 separate awaited queries per row (members, stages,
// tops_info, completion, use_cases, related_links, user_story_links, child_task_links,
// parent display-id), run per RR via Promise.all(rows.map(enrichRR)). That looked
// concurrent but wasn't: every query in a request is serialized onto one connection (see
// db/request-context.ts, the RLS backstop's identity-scoped transaction), so N rows meant
// N*9 sequential round-trips to Lakebase — measured at 14.5s for just 8 rows. This was
// already flagged and measured pre-migration in docs/FINAL_REVIEW.md (H-2, "GET /rrs is a
// 3N+1 fan-out") with its fix stated explicitly: one indexed query with real JOINs, not
// fewer-but-still-many round trips. Every rr_id used below already has an index (see
// db/migrations/0001_lakebase_schema.sql), so these correlated subqueries are index
// lookups Postgres runs server-side inside one round trip — not N application-level ones.
const RR_SELECT = `
  SELECT
    r.*,
    (SELECT l.use_case_number FROM rr_use_case_link l WHERE l.rr_id = r.id) AS use_case_number,
    (SELECT u.name FROM users u WHERE u.id = r.created_by) AS created_by_name,
    (SELECT u.name FROM users u WHERE u.id = r.last_edited_by) AS last_edited_by_name,
    COALESCE((
      SELECT json_agg(json_build_object('role', m.role, 'email', m.email))
      FROM rr_members m WHERE m.rr_id = r.id
    ), '[]') AS members_raw,
    COALESCE((
      SELECT json_agg(json_build_object(
        'stage_id', s.stage_id, 'status', s.status, 'updated_at', s.updated_at,
        'updated_by', s.updated_by, 'seq', s.seq,
        'latest_detail', (
          SELECT t.detail FROM rr_stage_transitions t
          WHERE t.rr_id = s.rr_id AND t.stage_id = s.stage_id
          ORDER BY t.created_at DESC LIMIT 1
        )
      ) ORDER BY s.seq)
      FROM rr_approval_stages s WHERE s.rr_id = r.id
    ), '[]') AS stages_raw,
    (
      SELECT json_build_object(
        'cr_number', cr_number, 'cr_executor', cr_executor,
        'cr_presentation_date', cr_presentation_date, 'planned_deployment', planned_deployment
      )
      FROM tops_deployment_info WHERE rr_id = r.id
    ) AS tops_info,
    (
      SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'approved') / NULLIF(COUNT(*), 0))
      FROM rr_approval_stages WHERE rr_id = r.id
    ) AS completion_raw,
    COALESCE((
      SELECT json_agg(json_build_object('id', id, 'description', description) ORDER BY row_order)
      FROM rr_use_cases WHERE rr_id = r.id
    ), '[]') AS use_cases_raw,
    COALESCE((
      SELECT json_agg(json_build_object('id', id, 'url', url, 'comment', comment) ORDER BY row_order)
      FROM rr_related_links WHERE rr_id = r.id
    ), '[]') AS related_links_raw,
    COALESCE((
      SELECT json_agg(json_build_object('id', id, 'work_item_id', work_item_id, 'comment', comment) ORDER BY row_order)
      FROM rr_work_item_links WHERE rr_id = r.id AND link_type = 'user_story'
    ), '[]') AS user_story_links_raw,
    COALESCE((
      SELECT json_agg(json_build_object('id', id, 'work_item_id', work_item_id, 'comment', comment) ORDER BY row_order)
      FROM rr_work_item_links WHERE rr_id = r.id AND link_type = 'child_task'
    ), '[]') AS child_task_links_raw,
    (SELECT display_id FROM rrs WHERE id = r.parent_rr_id) AS parent_rr_display_id
  FROM rrs r
`;

interface EnrichedRRRow extends RRRow {
  members_raw: { role: string; email: string }[];
  stages_raw: { stage_id: string; status: string; updated_at: string | null; updated_by: string | null; seq: number; latest_detail: string | null }[];
  tops_info: { cr_number: string | null; cr_executor: string | null; cr_presentation_date: string | null; planned_deployment: string | null } | null;
  completion_raw: number | null;
  use_cases_raw: { id: string; description: string }[];
  related_links_raw: { id: string; url: string; comment: string | null }[];
  user_story_links_raw: { id: string; work_item_id: string; comment: string | null }[];
  child_task_links_raw: { id: string; work_item_id: string; comment: string | null }[];
  parent_rr_display_id: string | null;
}

// Same flags-from-latest-transition-detail logic stagesForRR used — kept identical since
// GET /:id/stages and the stage PATCH still call stagesForRR directly for a single RR.
function mapAggregatedRow(row: EnrichedRRRow) {
  const {
    members_raw, stages_raw, tops_info, completion_raw,
    use_cases_raw, related_links_raw, user_story_links_raw, child_task_links_raw,
    ...rest
  } = row;

  const members: Record<string, string[]> = { developers: [], leads: [], pdms: [] };
  for (const m of members_raw) {
    if      (m.role === "developer") members.developers.push(m.email);
    else if (m.role === "lead")      members.leads.push(m.email);
    else if (m.role === "pdm")       members.pdms.push(m.email);
  }

  const stages = stages_raw.map((s) => {
    const { flags, responses, snapshot } = parseStageDetail(s.latest_detail);
    return { stage_id: s.stage_id, status: s.status, updated_at: s.updated_at, updated_by: s.updated_by, seq: s.seq, flags, responses, snapshot };
  });

  return {
    ...rest,
    members,
    stages,
    tops_info: tops_info ?? null,
    completion: Number(completion_raw ?? 0),
    use_cases: use_cases_raw,
    related_links: related_links_raw,
    user_story_links: user_story_links_raw,
    child_task_links: child_task_links_raw,
  };
}

// Document content (the RR Document tabs) lives in rr_document_sections as one text value per
// field key — plain text for prose, a JSON string for table fields. Returned as `form_data` on
// single-RR reads only; the list endpoint stays light.
async function fetchEnrichedById(id: string) {
  const rows = await query<EnrichedRRRow>(`${RR_SELECT} WHERE r.id = ?`, [id]);
  if (!rows[0]) return null;
  const docs = await query<{ field_key: string; value: string }>(
    "SELECT field_key, value FROM rr_document_sections WHERE rr_id = ?", [id]
  );
  return { ...mapAggregatedRow(rows[0]), form_data: Object.fromEntries(docs.map((d) => [d.field_key, d.value])) };
}

const DOC_KEY = /^[A-Za-z0-9._-]{1,80}$/;
const DOC_VALUE_MAX = 200_000;

// Upserts the given keys in ONE statement (a statement per key would be ~250ms each against
// Lakebase). Keys not mentioned are left alone, so saving one tab never wipes another.
async function saveDocumentFields(rrId: string, fields: Record<string, string>, userId: string) {
  await query(
    `INSERT INTO rr_document_sections (rr_id, section, field_key, value, updated_by)
     SELECT ?::uuid, split_part(key, '-', 1), key, value, ?::uuid FROM jsonb_each_text(?::jsonb)
     ON CONFLICT (rr_id, field_key) DO UPDATE
       SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [rrId, userId, JSON.stringify(fields)]
  );
}

type EnrichedRR = NonNullable<Awaited<ReturnType<typeof fetchEnrichedById>>>;

// ── RR summary + sign-off gate (LAKEBASE_SCHEMA.md §9-§10) ──────────────────────
//
// The exact fields the summary is generated from, and the ones source_content_hash is
// computed over — deliberately RRFormPage-level only (title/use-cases/deployment/business
// info/effort/members), not the full RR Document body (introduction, DFD, test results, ...),
// which has no backend read path wired up yet at all. Keeping the hash scoped to only what
// the summary actually depends on means editing something the summary never saw (e.g. a
// related link) never falsely marks an approved summary stale.
function summaryContentFor(rr: EnrichedRR) {
  return {
    title: rr.title,
    rr_type: rr.rr_type,
    area_path: rr.area_path,
    iteration: rr.iteration,
    use_cases: rr.use_cases.map((u) => u.description),
    deployment_type: rr.deployment_type,
    deployment_reasoning: rr.deployment_reasoning,
    business_vertical: rr.business_vertical,
    platform: rr.platform,
    eta: rr.eta,
    members: rr.members,
    est_dev_effort_hours: rr.est_dev_effort_hours,
    est_release_effort_hours: rr.est_release_effort_hours,
  };
}

function contentHash(content: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

// Server-to-server call into rr-agent's one-shot /agents/summarize — same header pattern as
// the browser-facing proxy in routes/agents.ts: forward the caller's own token (rr-agent
// verifies it and rate-limits on it itself) plus this app's own service token.
async function callAgentSummarize(rrToken: string, rrContent: Record<string, unknown>): Promise<string> {
  const serviceToken = await getAppServiceToken();
  const headers = new Headers({ "Content-Type": "application/json" });
  if (rrToken) headers.set("X-RR-Token", rrToken);
  if (serviceToken) headers.set("Authorization", `Bearer ${serviceToken}`);

  const res = await fetch(`${AGENT_APP_URL}/agents/summarize`, {
    method: "POST",
    headers,
    body: JSON.stringify({ rr_content: rrContent }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`rr-agent summarize failed (${res.status}): ${await res.text()}`);
  const json = (await res.json()) as { summary_text: string };
  return json.summary_text;
}

// §14/§15: the single place that (re)computes rr_current_state from rr_approval_stages and
// denormalizes it onto rrs.status — never written any other way. Live/in-deployment-followup/
// closed/retired branches (§16) aren't reachable from this file yet; they get layered on once
// a deployment-tracking route exists to write rr_live_tracker/rr_deployment_stages.
async function recomputeCurrentState(rrId: string) {
  const stages = await query<{ status: string }>("SELECT status FROM rr_approval_stages WHERE rr_id = ?", [rrId]);

  let state: string;
  if (stages.length === 0) state = "draft";
  else if (stages.some(s => s.status === "revise")) state = "rejected";
  else if (stages.every(s => s.status === "pending")) state = "pending";
  else if (stages.every(s => s.status === "approved")) state = "completed";
  else state = "in_progress";

  await query(
    `INSERT INTO rr_current_state (rr_id, state, updated_at) VALUES (?, ?, now())
     ON CONFLICT (rr_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
    [rrId, state]
  );
  await query("UPDATE rrs SET status = ? WHERE id = ?", [state, rrId]);
}

// §15: what "the release form is OK" means, checked at first submission. This is a proposed
// mapping from RRFormPage's own required fields, not something the process diagram enumerates
// field-by-field (worth a sanity check against the real RR Team) — extended here to also cover
// area_path/iteration, RRFormPage's own "Core task setup" fields, not listed in the doc's
// original gate but a clear omission for anything calling itself a complete release form.
async function releaseFormGateFailures(rr: RRRow): Promise<string[]> {
  const missing: string[] = [];
  if (!rr.title?.trim())     missing.push("title");
  if (!rr.area_path?.trim()) missing.push("area path");
  if (!rr.iteration?.trim()) missing.push("iteration");

  const useCases = await query("SELECT 1 FROM rr_use_cases WHERE rr_id = ?", [rr.id]);
  if (!useCases.length) missing.push("at least one use case");

  for (const role of ["developer", "lead", "pdm"] as const) {
    const m = await query("SELECT 1 FROM rr_members WHERE rr_id = ? AND role = ?", [rr.id, role]);
    if (!m.length) missing.push(`at least one ${role}`);
  }

  if (!rr.deployment_type) missing.push("deployment type");
  if (rr.deployment_type && ["hybrid", "manual"].includes(rr.deployment_type) && !rr.deployment_reasoning?.trim()) {
    missing.push("deployment reasoning (required for hybrid/manual)");
  }
  if (!rr.business_vertical) missing.push("business vertical");
  if (!rr.platform)          missing.push("platform");
  if (!rr.eta)                missing.push("ETA");

  // Process steps 1a/1b: the use case (and, for a Normal RR, its ARB) exist before the form
  // does. Minor / Bug Fix link a parent use case instead and need no ARB.
  const linkedUseCase = await query("SELECT 1 FROM rr_use_case_link WHERE rr_id = ?", [rr.id]);
  if (!linkedUseCase.length) missing.push(rr.rr_type === "normal" ? "use case (create one under Identifiers)" : "parent use case");
  if (rr.rr_type === "normal" && !rr.arb_number) missing.push("ARB number (create one under Identifiers)");

  return missing;
}

// Mirrors initStages' seq-0-is-active convention for every later hand-off: when a stage is
// approved, the next stage by seq (if still 'pending') becomes the active one — otherwise
// nothing ever moves it off 'pending' and the pipeline silently stalls after stage 1.
// actor_id NULL = system-triggered, same convention as §18's other automatic transitions.
async function advanceNextStage(rrId: string, approvedStageId: string) {
  const current = await query<{ seq: number }>(
    "SELECT seq FROM rr_approval_stages WHERE rr_id = ? AND stage_id = ?", [rrId, approvedStageId]
  );
  if (!current[0]) return null;
  const next = await query<{ stage_id: string; status: string }>(
    "SELECT stage_id, status FROM rr_approval_stages WHERE rr_id = ? AND seq = ?", [rrId, current[0].seq + 1]
  );
  if (!next[0] || next[0].status !== "pending") return null;

  await query(
    "UPDATE rr_approval_stages SET status = 'reviewing', updated_at = now() WHERE rr_id = ? AND stage_id = ?",
    [rrId, next[0].stage_id]
  );
  await query(
    "INSERT INTO rr_stage_transitions (rr_id, stage_id, from_status, to_status, actor_id) VALUES (?, ?, 'pending', 'reviewing', NULL)",
    [rrId, next[0].stage_id]
  );
  return next[0].stage_id;
}

async function initStages(rrId: string, stageIds: string[] = DEFAULT_STAGES) {
  for (let seq = 0; seq < stageIds.length; seq++) {
    const status = seq === 0 ? "reviewing" : "pending";
    await query(
      "INSERT INTO rr_approval_stages (rr_id, stage_id, status, seq) VALUES (?, ?, ?, ?)",
      [rrId, stageIds[seq], status, seq]
    );
    await query(
      "INSERT INTO rr_stage_transitions (rr_id, stage_id, from_status, to_status, actor_id) VALUES (?, ?, NULL, ?, NULL)",
      [rrId, stageIds[seq], status]
    );
  }
  await recomputeCurrentState(rrId);
}

// ── GET /rrs — list all ───────────────────────────────────────────────────────

// Scoping was entirely absent before this — every role saw every RR in the system,
// including other users' unsubmitted drafts. Fixed at the query itself rather than in each
// page, so no future consumer of this endpoint can forget to filter (the exact bug we kept
// finding page by page this session):
//   developer/pdm — only RRs they created or are a member of, drafts included (still theirs
//     to keep editing).
//   reviewer roles (rr-team/privacy/tops/rr-manager/data-engineer) — only RRs that have
//     actually been submitted (display_id set); a draft was never sent to anyone.
//   admin — unrestricted, matches every other admin-bypass check in this file.
rrs.get("/", async (c) => {
  const user = c.get("user");

  let rows: EnrichedRRRow[];
  if (user.role === "admin") {
    rows = await query<EnrichedRRRow>(`${RR_SELECT} ORDER BY r.created_at DESC`);
  } else if (user.role === "developer" || user.role === "pdm") {
    rows = await query<EnrichedRRRow>(
      `${RR_SELECT}
       WHERE r.created_by = ?
          OR EXISTS (SELECT 1 FROM rr_members m2 WHERE m2.rr_id = r.id AND m2.user_id = ?)
       ORDER BY r.created_at DESC`,
      [user.userId, user.userId]
    );
  } else {
    rows = await query<EnrichedRRRow>(`${RR_SELECT} WHERE r.display_id IS NOT NULL ORDER BY r.created_at DESC`);
  }
  return c.json(rows.map(mapAggregatedRow));
});

// ── GET /rrs/stats — dashboard numbers ───────────────────────────────────────
//
// Same scoping as GET /rrs (developer/pdm: own + member RRs; reviewers: submitted only; admin:
// all), applied once in the `visible` CTE so every figure below agrees with the list the user
// can actually open. Registered before /:id so "stats" is not read as an id.
rrs.get("/stats", async (c) => {
  const user = c.get("user");

  let scope = "WHERE r.display_id IS NOT NULL";
  let params: unknown[] = [];
  if (user.role === "admin") {
    scope = "";
  } else if (user.role === "developer" || user.role === "pdm") {
    scope = `WHERE r.created_by = ? OR EXISTS (SELECT 1 FROM rr_members m WHERE m.rr_id = r.id AND m.user_id = ?)`;
    params = [user.userId, user.userId];
  }
  const visible = `WITH visible AS (SELECT r.id, r.display_id, r.status FROM rrs r ${scope})`;

  const [byState, byStage, cycle, rework, recent] = await Promise.all([
    query<{ status: string; n: number }>(`${visible} SELECT status, count(*)::int AS n FROM visible GROUP BY status`, params),
    // Open work per approval stage: the stage is waiting on that team right now.
    query<{ stage_id: string; n: number }>(
      `${visible} SELECT s.stage_id, count(*)::int AS n
       FROM rr_approval_stages s JOIN visible v ON v.id = s.rr_id
       WHERE s.status = 'reviewing' GROUP BY s.stage_id`, params),
    // Days from first stage event to the last approval, for completed RRs only.
    query<{ avg_days: string | null; n: number }>(
      `${visible} SELECT avg(extract(epoch FROM (t.last_at - t.first_at)) / 86400)::numeric(10,1) AS avg_days, count(*)::int AS n
       FROM visible v JOIN (
         SELECT rr_id, min(created_at) AS first_at, max(created_at) AS last_at FROM rr_stage_transitions GROUP BY rr_id
       ) t ON t.rr_id = v.id
       WHERE v.status = 'completed'`, params),
    // Rework = a submitted RR that any stage sent back for revision at least once.
    query<{ submitted: number; reworked: number }>(
      `${visible} SELECT count(*)::int AS submitted,
              count(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM rr_stage_transitions t WHERE t.rr_id = v.id AND t.to_status = 'revise'))::int AS reworked
       FROM visible v WHERE v.display_id IS NOT NULL`, params),
    query<{ display_id: string | null; stage_id: string; to_status: string; detail: string | null; actor: string | null; created_at: string }>(
      `${visible} SELECT v.display_id, t.stage_id, t.to_status, t.detail,
              (SELECT u.name FROM users u WHERE u.id = t.actor_id) AS actor, t.created_at
       FROM rr_stage_transitions t JOIN visible v ON v.id = t.rr_id
       WHERE t.from_status IS NOT NULL
       ORDER BY t.created_at DESC LIMIT 8`, params),
  ]);

  const counts: Record<string, number> = { draft: 0, pending: 0, in_progress: 0, completed: 0, rejected: 0 };
  for (const r of byState) counts[r.status] = (counts[r.status] ?? 0) + r.n;
  const submitted = rework[0]?.submitted ?? 0;

  return c.json({
    total: Object.values(counts).reduce((a, b) => a + b, 0),
    by_state: counts,
    open_by_stage: Object.fromEntries(byStage.map(r => [r.stage_id, r.n])),
    avg_cycle_days: cycle[0]?.avg_days == null ? null : Number(cycle[0].avg_days),
    completed_count: cycle[0]?.n ?? 0,
    rework_rate: submitted ? Math.round(((rework[0]?.reworked ?? 0) / submitted) * 100) : null,
    recent_activity: recent,
  });
});

// ── GET /rrs/:id — single RR ─────────────────────────────────────────────────

rrs.get("/:id", async (c) => {
  const enriched = await fetchEnrichedById(c.req.param("id"));
  if (!enriched) return c.json({ error: "Not found" }, 404);
  return c.json(enriched);
});

// ── POST /rrs — create a draft ───────────────────────────────────────────────
//
// §15: creates a numberless draft — no display_id, no approval stages, rr_current_state =
// 'draft'. Nothing is generated until POST /rrs/:id/submit passes the release-form gate.

rrs.post("/", async (c) => {
  const user = c.get("user");
  const body = await c.req.json<{
    title: string;
    rr_type?: "normal" | "minor" | "bug-fix";
    area_path?: string;
    iteration?: string;
    eta?: string;
    members?: { developers?: string[]; leads?: string[]; pdms?: string[] };
  }>();

  if (!body.title?.trim()) return c.json({ error: "title is required" }, 400);

  const created = (await query<RRRow>(
    `INSERT INTO rrs (title, rr_type, status, area_path, iteration, eta, created_by, last_edited_by)
     VALUES (?, ?, 'draft', ?, ?, ?, ?, ?) RETURNING *`,
    [body.title.trim(), body.rr_type ?? "normal", body.area_path ?? null, body.iteration ?? null, body.eta ?? null, user.userId, user.userId]
  ))[0];

  if (body.members) {
    for (const e of body.members.developers ?? []) await insertMember(created.id, "developer", e);
    for (const e of body.members.leads      ?? []) await insertMember(created.id, "lead",      e);
    for (const e of body.members.pdms       ?? []) await insertMember(created.id, "pdm",       e);
  }

  await query(
    `INSERT INTO rr_current_state (rr_id, state, updated_at) VALUES (?, 'draft', now())`,
    [created.id]
  );

  return c.json(await fetchEnrichedById(created.id), 201);
});

// ── POST /rrs/:id/submit — the §15 release-form gate ─────────────────────────

rrs.post("/:id/submit", async (c) => {
  const user = c.get("user");
  const id   = c.req.param("id");

  const existing = await query<RRRow>("SELECT * FROM rrs WHERE id = ?", [id]);
  if (!existing[0]) return c.json({ error: "Not found" }, 404);
  const rr = existing[0];

  if (rr.display_id) return c.json({ error: "This RR has already been submitted" }, 400);
  if (!(await canModifyRR(user, id, rr.created_by))) return c.json({ error: "Forbidden" }, 403);

  const missing = await releaseFormGateFailures(rr);
  if (missing.length > 0) {
    return c.json({ error: "Release form incomplete", missing }, 422);
  }

  // §15: display_id is minted only once, here, when the release-form gate passes. It comes from
  // the number ledger (server/db/ids.ts), which is atomic and never hands out the same number
  // twice — the old count-and-check scan could give two concurrent submits the same one.
  const ledger = await allocateNumber("RR", user.userId);
  const displayId = ledger.number;
  await query("UPDATE rrs SET display_id = ? WHERE id = ?", [displayId, id]);
  await markUsed(displayId, id);
  await initStages(id);

  await Promise.all([
    createNotif({ type: "submission", targetRole: "rr-manager", title: `New RR submitted: ${displayId}`, description: `${user.name} has submitted a new release request awaiting assignment.`, rrId: id }),
    createNotif({ type: "submission", targetRole: "rr-team",    title: `New RR submitted: ${displayId}`, description: `A new release request is awaiting RR Team review and sign-off.`,      rrId: id }),
  ]);

  return c.json(await fetchEnrichedById(id));
});

// ── GET /rrs/:id/gate ─────────────────────────────────────────────────────────
// What is still missing before this RR can be submitted — the same check POST /:id/submit runs,
// without submitting. Lets the assistant tell the developer exactly what to add.

rrs.get("/:id/gate", async (c) => {
  const user = c.get("user");
  const id   = c.req.param("id");
  const rr = (await query<RRRow>("SELECT * FROM rrs WHERE id = ?", [id]))[0];
  if (!rr) return c.json({ error: "Not found" }, 404);
  if (!(await canModifyRR(user, id, rr.created_by))) return c.json({ error: "Forbidden" }, 403);
  return c.json({ submitted: !!rr.display_id, missing: rr.display_id ? [] : await releaseFormGateFailures(rr) });
});

// ── PATCH /rrs/:id — update fields ───────────────────────────────────────────

rrs.patch("/:id", async (c) => {
  const user = c.get("user");
  const id   = c.req.param("id");
  const body = await c.req.json<{
    title?: string;
    rr_type?: string;
    area_path?: string;
    iteration?: string;
    user_story_id?: string;
    feature_id?: string;
    task_id?: string;
    arb_number?: string;
    use_case_number?: string;
    form_data?: Record<string, string>;
    eta?: string;
    eta_change_reason?: string;
    rr_team_member?: string;
    deployment_type?: string;
    deployment_reasoning?: string;
    business_vertical?: string;
    platform?: string;
    regularised_by_tops?: boolean;
    tops_reasoning?: string;
    parent_business_use_case?: string;
    parent_rr_display_id?: string;
    est_dev_effort_hours?: number;
    est_release_effort_hours?: number;
    actual_dev_effort_hours?: number;
    actual_release_effort_hours?: number;
    original_estimate_hours?: number;
    remaining_hours?: number;
    completed_hours?: number;
    members?: { developers?: string[]; leads?: string[]; pdms?: string[] };
    use_cases?: string[];
    related_links?: { url: string; comment?: string }[];
    user_story_links?: { workItemId: string; comment?: string }[];
    child_task_links?: { workItemId: string; comment?: string }[];
  }>();

  const existing = await query<{ id: string; created_by: string }>("SELECT id, created_by FROM rrs WHERE id = ?", [id]);
  if (!existing[0]) return c.json({ error: "Not found" }, 404);
  if (!(await canModifyRR(user, id, existing[0].created_by))) return c.json({ error: "Forbidden" }, 403);

  const allowed = [
    "title", "rr_type", "area_path", "iteration", "eta", "eta_change_reason", "rr_team_member",
    "user_story_id", "feature_id", "task_id", "arb_number",
    "deployment_type", "deployment_reasoning", "business_vertical", "platform",
    "regularised_by_tops", "tops_reasoning", "parent_business_use_case",
    "est_dev_effort_hours", "est_release_effort_hours",
    "actual_dev_effort_hours", "actual_release_effort_hours",
    "original_estimate_hours", "remaining_hours", "completed_hours",
  ] as const;
  if (body.form_data !== undefined) {
    const bad = Object.entries(body.form_data).find(([k, v]) => !DOC_KEY.test(k) || typeof v !== "string" || v.length > DOC_VALUE_MAX);
    if (bad) return c.json({ error: `Invalid document field "${bad[0].slice(0, 40)}"` }, 400);
    if (MASKING_REPORT_KEY in body.form_data) return c.json({ error: `"${MASKING_REPORT_KEY}" is written by the server` }, 400);
  }

  // User Story / Feature / Task IDs are Azure DevOps work-item IDs. Until that integration exists
  // there is nothing to look them up in, so at least reject obvious junk: letters, digits, dot,
  // dash, underscore, up to 40 characters ("1234", "US-1234"). Empty clears the field.
  for (const key of ["user_story_id", "feature_id", "task_id"] as const) {
    const v = body[key];
    if (v && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(v)) {
      const label = key === "user_story_id" ? "User Story ID" : key === "feature_id" ? "Feature ID" : "Task ID";
      return c.json({ error: `${label} "${v}" isn't a valid work-item ID — use letters, digits, "-" "_" or ".", max 40 characters` }, 400);
    }
  }

  // Use Case / ARB are linked from the registry (db/migrations/0004), never typed free-hand:
  // a non-empty number must exist there. Empty clears the link.
  if (body.use_case_number) {
    if (!(await query("SELECT 1 FROM use_cases WHERE use_case_number = ?", [body.use_case_number])).length) {
      return c.json({ error: `Use case ${body.use_case_number} does not exist — create it under Identifiers first` }, 400);
    }
  }
  if (body.arb_number) {
    if (!(await query("SELECT 1 FROM arbs WHERE arb_number = ?", [body.arb_number])).length) {
      return c.json({ error: `ARB ${body.arb_number} does not exist — create it under Identifiers first` }, 400);
    }
  }

  const sets: string[] = ["last_edited_by = ?", "last_edited_at = now()"];
  const vals: (string | number | boolean | null)[] = [user.userId];

  for (const key of allowed) {
    if (body[key] !== undefined) { sets.push(`${key} = ?`); vals.push(body[key] as string | number | boolean); }
  }

  await query(`UPDATE rrs SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);

  // Raw PII never reaches the database: sample tables are masked here, before the write, and the
  // author is told what changed (masking_report). See docs/PLAN_PII_MASKING.md.
  let maskingReport: FieldMaskReport[] = [];
  if (body.form_data !== undefined && Object.keys(body.form_data).length) {
    const masked = await maskDocumentFields(body.form_data, async () =>
      Object.fromEntries((await query<{ field_key: string; value: string }>(
        "SELECT field_key, value FROM rr_document_sections WHERE rr_id = ? AND field_key IN ('infosec-dict','tbl-dict')", [id]
      )).map((d) => [d.field_key, d.value])));
    maskingReport = masked.report;
    const toSave = { ...masked.fields };
    if (masked.sawSamples) {
      toSave[MASKING_REPORT_KEY] = JSON.stringify({ at: new Date().toISOString(), total: maskingReport.reduce((n, e) => n + e.count, 0), entries: maskingReport });
    }
    await saveDocumentFields(id, toSave, user.userId);
    // typed copy for Unity Catalog (migration 0011), rebuilt from what is now stored
    if ([...SAMPLE_FIELD_KEYS, ...DICT_FIELD_KEYS].some((k) => k in toSave)) await refreshProjection(id);
  }

  if (body.use_case_number !== undefined) {
    if (body.use_case_number === "") {
      await query("DELETE FROM rr_use_case_link WHERE rr_id = ?", [id]);
    } else {
      await query(
        `INSERT INTO rr_use_case_link (rr_id, use_case_number, linked_by) VALUES (?, ?, ?)
         ON CONFLICT (rr_id) DO UPDATE SET use_case_number = EXCLUDED.use_case_number, linked_by = EXCLUDED.linked_by, linked_at = now()`,
        [id, body.use_case_number, user.userId]
      );
    }
  }

  if (body.members) {
    await query("DELETE FROM rr_members WHERE rr_id = ?", [id]);
    for (const e of body.members.developers ?? []) await insertMember(id, "developer", e);
    for (const e of body.members.leads      ?? []) await insertMember(id, "lead",      e);
    for (const e of body.members.pdms       ?? []) await insertMember(id, "pdm",       e);
  }

  if (body.use_cases) await replaceUseCases(id, body.use_cases);
  if (body.related_links) await replaceRelatedLinks(id, body.related_links);
  if (body.user_story_links) await replaceWorkItemLinks(id, "user_story", body.user_story_links);
  if (body.child_task_links) await replaceWorkItemLinks(id, "child_task", body.child_task_links);

  // Parent-RR link is stored as a real FK, but the form only has a human-typed display_id
  // (e.g. "RR-2024-001") to work with — resolve it here rather than exposing raw UUIDs to the
  // frontend. Best-effort: an unmatched/blank display_id just clears the link, never blocks
  // the save.
  if (body.parent_rr_display_id !== undefined) {
    const trimmed = body.parent_rr_display_id.trim();
    const parent = trimmed
      ? await query<{ id: string }>("SELECT id FROM rrs WHERE display_id = ?", [trimmed])
      : [];
    await query("UPDATE rrs SET parent_rr_id = ? WHERE id = ?", [parent[0]?.id ?? null, id]);
  }

  return c.json({ ...(await fetchEnrichedById(id)), masking_report: maskingReport });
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
  const body    = await c.req.json<{ status: string; flags?: Record<string, string>; snapshot?: Record<string, string> }>();

  const VALID = ["pending", "reviewing", "approved", "revise"];
  if (!VALID.includes(body.status)) return c.json({ error: `status must be one of: ${VALID.join(", ")}` }, 400);

  const stage = await query<{ stage_id: string; status: string }>(
    "SELECT stage_id, status FROM rr_approval_stages WHERE rr_id = ? AND stage_id = ?", [rrId, stageId]
  );
  if (!stage[0]) return c.json({ error: "Stage not found for this RR" }, 404);

  if (!canApproveStage(user.role, stageId)) return c.json({ error: "Forbidden" }, 403);

  await query(
    "UPDATE rr_approval_stages SET status = ?, updated_at = now(), updated_by = ? WHERE rr_id = ? AND stage_id = ?",
    [body.status, user.userId, rrId, stageId]
  );
  await query(
    "INSERT INTO rr_stage_transitions (rr_id, stage_id, from_status, to_status, detail, actor_id) VALUES (?, ?, ?, ?, ?, ?)",
    [rrId, stageId, stage[0].status, body.status, body.flags ? JSON.stringify({ ...body.flags, ...(body.snapshot ? { __snapshot: body.snapshot } : {}) }) : null, user.userId]
  );
  await recomputeCurrentState(rrId);

  const displayIdRow = (await query<{ display_id: string | null }>("SELECT display_id FROM rrs WHERE id = ?", [rrId]))[0];
  const label = displayIdRow?.display_id ?? rrId;

  const stageLabel: Record<string, string> = { "rr-team": "RR Team", privacy: "Privacy", tops: "TOPs" };
  const stageName = stageLabel[stageId] ?? stageId;
  const notifPromises: Promise<void>[] = [];

  if (body.status === "reviewing" && ["rr-team", "privacy", "tops"].includes(stageId)) {
    notifPromises.push(createNotif({ type: "assignment", targetRole: stageId, title: `${label} assigned for ${stageName} review`, description: `This release request is now in your queue for review and sign-off.`, rrId }));
  } else if (body.status === "approved") {
    notifPromises.push(
      createNotif({ type: "approval", targetRole: "developer", title: `${label} approved by ${stageName}`, description: `The ${stageName} stage has been cleared. Check the dashboard for next steps.`, rrId }),
      createNotif({ type: "approval", targetRole: "pdm",       title: `${label} approved by ${stageName}`, description: `The ${stageName} stage has been cleared.`, rrId }),
    );
    const nextStageId = await advanceNextStage(rrId, stageId);
    if (nextStageId) {
      const nextStageName = stageLabel[nextStageId] ?? nextStageId;
      notifPromises.push(createNotif({ type: "assignment", targetRole: nextStageId, title: `${label} assigned for ${nextStageName} review`, description: `This release request is now in your queue for review and sign-off.`, rrId }));
    }
    if (stageId === "tops") {
      notifPromises.push(
        createNotif({ type: "deployment", targetRole: "rr-manager", title: `${label} cleared all stages`, description: `All approval stages are complete. This RR is ready for deployment.`, rrId }),
        createNotif({ type: "deployment", targetRole: "admin",      title: `${label} is deployment ready`, description: `All approval stages cleared. Awaiting execution from the deployment team.`, rrId }),
      );
    }
  } else if (body.status === "revise") {
    notifPromises.push(
      createNotif({ type: "stage", targetRole: "developer", title: `${label} requires revision`, description: `${stageName} has requested changes to the release request.`, rrId }),
      createNotif({ type: "stage", targetRole: "pdm",       title: `${label} requires revision`, description: `${stageName} has requested changes to the release request.`, rrId }),
    );
  }

  await Promise.all(notifPromises);

  return c.json(await stagesForRR(rrId));
});

// ── POST /rrs/:id/resubmit ────────────────────────────────────────────────────
// The developer's answer to a send-back: moves the stage that asked for changes from `revise`
// back to `reviewing`, keeps the reviewer's flags and attaches the developer's per-field responses.

rrs.post("/:id/resubmit", async (c) => {
  const user = c.get("user");
  const rrId = c.req.param("id");
  if (["rr-team", "privacy", "tops"].includes(user.role)) return c.json({ error: "Reviewers cannot resubmit" }, 403);

  const rr = (await query<{ created_by: string }>("SELECT created_by FROM rrs WHERE id = ?", [rrId]))[0];
  if (!rr) return c.json({ error: "Not found" }, 404);
  if (!(await canModifyRR(user, rrId, rr.created_by))) return c.json({ error: "Forbidden" }, 403);

  const body = await c.req.json<{ responses?: Record<string, unknown> }>().catch(() => ({} as { responses?: Record<string, unknown> }));
  const responses: Record<string, string> = {};
  for (const [k, v] of Object.entries(body.responses ?? {})) {
    if (typeof v === "string" && v.trim()) responses[k] = v.trim().slice(0, 2000);
  }

  const revise = (await stagesForRR(rrId)).find((s) => s.status === "revise");
  if (!revise) return c.json({ error: "Nothing to resubmit: no stage has asked for changes" }, 400);

  await query(
    "UPDATE rr_approval_stages SET status = 'reviewing', updated_at = now(), updated_by = ? WHERE rr_id = ? AND stage_id = ?",
    [user.userId, rrId, revise.stage_id]
  );
  await query(
    "INSERT INTO rr_stage_transitions (rr_id, stage_id, from_status, to_status, detail, actor_id) VALUES (?, ?, 'revise', 'reviewing', ?, ?)",
    [rrId, revise.stage_id, JSON.stringify({ __resubmit: { flags: revise.flags, responses, snapshot: revise.snapshot } }), user.userId]
  );
  await recomputeCurrentState(rrId);

  const label = (await query<{ display_id: string | null }>("SELECT display_id FROM rrs WHERE id = ?", [rrId]))[0]?.display_id ?? rrId;
  const stageName = ({ "rr-team": "RR Team", privacy: "Privacy", tops: "TOPs" } as Record<string, string>)[revise.stage_id] ?? revise.stage_id;
  await createNotif({ type: "assignment", targetRole: revise.stage_id, title: `${label} resubmitted for ${stageName} review`, description: "The developer has answered your comments. Compare the changes and decide.", rrId });

  return c.json(await stagesForRR(rrId));
});

// ── DELETE /rrs/:id ───────────────────────────────────────────────────────────

rrs.delete("/:id", async (c) => {
  const user = c.get("user");
  const id   = c.req.param("id");
  const existing = await query<{ id: string; created_by: string }>("SELECT id, created_by FROM rrs WHERE id = ?", [id]);
  if (!existing[0]) return c.json({ error: "Not found" }, 404);
  if (!(await canModifyRR(user, id, existing[0].created_by))) return c.json({ error: "Forbidden" }, 403);
  // Real FK cascades now (ON DELETE CASCADE throughout the migration) — Postgres handles every
  // child table itself. No manual per-table deletes needed, unlike Delta which enforced none.
  await query("DELETE FROM rrs WHERE id = ?", [id]);
  return c.json({ deleted: id });
});

// ── POST /rrs/:id/summary/generate — LAKEBASE_SCHEMA.md §9 ─────────────────────

rrs.post("/:id/summary/generate", async (c) => {
  const user = c.get("user");
  const id   = c.req.param("id");

  const rr = await fetchEnrichedById(id);
  if (!rr) return c.json({ error: "Not found" }, 404);
  if (!(await canModifyRR(user, id, rr.created_by))) return c.json({ error: "Forbidden" }, 403);

  const content = summaryContentFor(rr);
  const hash = contentHash(content);
  const rrToken = c.req.header("X-RR-Token") ?? c.req.header("Authorization")?.replace(/^Bearer /, "") ?? "";
  const summaryText = await callAgentSummarize(rrToken, content);

  const nextVersion = await query<{ v: number }>(
    "SELECT COALESCE(MAX(version), 0) + 1 AS v FROM rr_summaries WHERE rr_id = ?", [id]
  );
  const version = nextVersion[0]?.v ?? 1;

  const created = (await query<{ id: string }>(
    `INSERT INTO rr_summaries (rr_id, version, summary_text, source_content_hash, generated_by, status)
     VALUES (?, ?, ?, ?, 'rr-summarizer-v1', 'pending_signoff') RETURNING id`,
    [id, version, summaryText, hash]
  ))[0];

  const created_summary = (await query<SummaryRow>("SELECT * FROM rr_summaries WHERE id = ?", [created.id]))[0];
  const can_sign_off = user.role === "admin" || user.userId === rr.created_by;
  return c.json({ summary: created_summary, can_sign_off }, 201);
});

// ── GET /rrs/:id/summary — latest version, staleness checked on read ───────────

rrs.get("/:id/summary", async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const rr = await fetchEnrichedById(id);
  if (!rr) return c.json({ error: "Not found" }, 404);

  const summary = (await query<SummaryRow>(
    "SELECT * FROM rr_summaries WHERE rr_id = ? ORDER BY version DESC LIMIT 1", [id]
  ))[0];
  // can_sign_off tells the frontend whether to show Accept/Reject at all — the POST
  // /signoff route re-checks this itself regardless, this is a UI hint, not the real gate.
  const can_sign_off = user.role === "admin" || user.userId === rr.created_by;
  if (!summary) return c.json({ summary: null, can_sign_off });

  // "Background check" from §9, done inline at read time instead of a literal cron job —
  // same pattern this app already uses for computed values like `completion`.
  if (summary.status === "approved") {
    const currentHash = contentHash(summaryContentFor(rr));
    if (currentHash !== summary.source_content_hash) {
      await query("UPDATE rr_summaries SET status = 'stale' WHERE id = ?", [summary.id]);
      summary.status = "stale";
    }
  }

  return c.json({ summary, can_sign_off });
});

// ── POST /rrs/:id/summary/signoff — creator-only gate, feeds rr_index_content ──

rrs.post("/:id/summary/signoff", async (c) => {
  const user = c.get("user");
  const id   = c.req.param("id");
  const body = await c.req.json<{ decision: "approved" | "rejected"; rejection_reason?: string }>();

  if (!["approved", "rejected"].includes(body.decision)) {
    return c.json({ error: "decision must be 'approved' or 'rejected'" }, 400);
  }

  const rr = await fetchEnrichedById(id);
  if (!rr) return c.json({ error: "Not found" }, 404);

  // Deliberately narrower than canModifyRR: this is the RR's own creator confirming the
  // summary reads right, not the broader "who can edit this RR" set (LAKEBASE_SCHEMA.md §9:
  // "app layer enforces signed_off_by = rrs.created_by").
  if (user.role !== "admin" && user.userId !== rr.created_by) {
    return c.json({ error: "Forbidden — only this RR's creator can sign off on its summary" }, 403);
  }

  const summary = (await query<SummaryRow>(
    "SELECT * FROM rr_summaries WHERE rr_id = ? ORDER BY version DESC LIMIT 1", [id]
  ))[0];
  if (!summary) return c.json({ error: "No summary to sign off on" }, 404);
  if (summary.status !== "pending_signoff") {
    return c.json({ error: `Summary is already ${summary.status} — generate a new version to re-review` }, 400);
  }

  if (body.decision === "approved") {
    await query(
      "UPDATE rr_summaries SET status = 'approved', signed_off_by = ?, signed_off_at = now() WHERE id = ?",
      [user.userId, summary.id]
    );
    // The hand-off: a real, eligible row for the future Vector Search sync job to drain
    // (WHERE eligible_at IS NOT NULL AND indexed_at IS NULL — LAKEBASE_SCHEMA.md §10).
    await query(
      `INSERT INTO rr_index_content (rr_id, content_type, source_ref, chunk_text, eligible_at, data_domain)
       VALUES (?, 'summary', ?, ?, now(), ?)`,
      [id, summary.id, summary.summary_text, rr.business_vertical ?? "general"]
    );
  } else {
    await query(
      "UPDATE rr_summaries SET status = 'rejected', rejection_reason = ? WHERE id = ?",
      [body.rejection_reason ?? null, summary.id]
    );
  }

  const updated = (await query<SummaryRow>("SELECT * FROM rr_summaries WHERE id = ?", [summary.id]))[0];
  return c.json({ summary: updated, can_sign_off: true });
});

export default rrs;
