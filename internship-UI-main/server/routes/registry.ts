import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { query } from "../db/client.ts";
import { requireAuth, requireRole, type JWTPayload } from "../middleware/auth.ts";

// Use Case / ARB registry (db/migrations/0004_use_case_arb_registry.sql). Process steps 1a/1b:
// these exist before an RR does, and the RR Form links to them by number. The database mints
// the numbers (column defaults), so the API never accepts one from the client.
const registry = new Hono<{ Variables: { user: JWTPayload } }>();
registry.use("*", requireAuth);

const opt = z.string().trim().max(2000).optional();

const UseCaseSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  description: opt,
  acceptance_criteria: opt,
  link: opt,
  business_vertical: opt,
  platform: opt,
  priority: opt,
  pdm_owner: opt,
  business_team: opt,
});

const ArbSchema = z.object({
  use_case_number: z.string().trim().min(1, "Pick the use case this ARB belongs to"),
  name: z.string().trim().min(1, "ARB name is required").max(200),
  status: opt,
  schedule_date: opt,
  data: z.record(z.string(), z.unknown()).optional(),
});

const ArbPatchSchema = ArbSchema.partial().omit({ use_case_number: true });

const nil = (v: string | undefined) => (v === undefined || v === "" ? null : v);

// ── Use cases ────────────────────────────────────────────────────────────────

registry.get("/use-cases", async (c) => {
  const rows = await query(
    `SELECT u.*, usr.name AS created_by_name
     FROM use_cases u JOIN users usr ON usr.id = u.created_by
     ORDER BY u.created_at DESC`
  );
  return c.json(rows);
});

registry.post("/use-cases", requireRole("developer", "pdm"), zValidator("json", UseCaseSchema), async (c) => {
  const user = c.get("user");
  const b = c.req.valid("json");
  const created = (await query(
    `INSERT INTO use_cases
       (title, description, acceptance_criteria, link, business_vertical, platform, priority, pdm_owner, business_team, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    [b.title, nil(b.description), nil(b.acceptance_criteria), nil(b.link), nil(b.business_vertical),
     nil(b.platform), nil(b.priority), nil(b.pdm_owner), nil(b.business_team), user.userId]
  ))[0];
  return c.json(created, 201);
});

// ── ARBs ─────────────────────────────────────────────────────────────────────

registry.get("/arbs", async (c) => {
  const rows = await query(
    `SELECT a.*, usr.name AS created_by_name
     FROM arbs a JOIN users usr ON usr.id = a.created_by
     ORDER BY a.created_at DESC`
  );
  return c.json(rows);
});

registry.post("/arbs", requireRole("developer", "pdm"), zValidator("json", ArbSchema), async (c) => {
  const user = c.get("user");
  const b = c.req.valid("json");

  if (!(await query("SELECT 1 FROM use_cases WHERE use_case_number = ?", [b.use_case_number])).length) {
    return c.json({ error: `Use case ${b.use_case_number} does not exist` }, 400);
  }

  const created = (await query(
    `INSERT INTO arbs (use_case_number, name, status, schedule_date, data, created_by)
     VALUES (?, ?, ?, ?, ?::jsonb, ?) RETURNING *`,
    [b.use_case_number, b.name, nil(b.status), nil(b.schedule_date), JSON.stringify(b.data ?? {}), user.userId]
  ))[0];
  return c.json(created, 201);
});

registry.patch("/arbs/:id", requireRole("developer", "pdm"), zValidator("json", ArbPatchSchema), async (c) => {
  const user = c.get("user");
  const id = c.req.param("id");
  const b = c.req.valid("json");

  const existing = (await query<{ created_by: string }>("SELECT created_by FROM arbs WHERE id = ?", [id]))[0];
  if (!existing) return c.json({ error: "Not found" }, 404);
  if (existing.created_by !== user.userId && user.role !== "admin") return c.json({ error: "Forbidden" }, 403);

  const sets: string[] = ["updated_at = now()"];
  const vals: (string | null)[] = [];
  if (b.name !== undefined)          { sets.push("name = ?");          vals.push(b.name); }
  if (b.status !== undefined)        { sets.push("status = ?");        vals.push(nil(b.status)); }
  if (b.schedule_date !== undefined) { sets.push("schedule_date = ?"); vals.push(nil(b.schedule_date)); }
  if (b.data !== undefined)          { sets.push("data = ?::jsonb");   vals.push(JSON.stringify(b.data)); }

  const updated = (await query(`UPDATE arbs SET ${sets.join(", ")} WHERE id = ? RETURNING *`, [...vals, id]))[0];
  return c.json(updated);
});

export default registry;
