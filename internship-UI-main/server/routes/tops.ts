import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, requireRole } from "../middleware/auth.ts";

const tops = new Hono();
tops.use("*", requireAuth);

interface TopsRow {
  rr_id: string;
  cr_number: string;
  cr_executor: string;
  cr_presentation_date: string;
  planned_deployment: string;
}

async function rrExists(id: string) {
  return (await query("SELECT id FROM rrs WHERE id = ?", [id])).length > 0;
}

// ── GET /rrs/:id/tops-info ────────────────────────────────────────────────────

tops.get("/:id/tops-info", async (c) => {
  const id = c.req.param("id");
  if (!await rrExists(id)) return c.json({ error: "RR not found" }, 404);

  const rows = await query<TopsRow>("SELECT * FROM tops_deployment_info WHERE rr_id = ?", [id]);
  return c.json(rows[0] ?? { rr_id: id, cr_number: "", cr_executor: "", cr_presentation_date: "", planned_deployment: "" });
});

// ── PATCH /rrs/:id/tops-info ──────────────────────────────────────────────────

tops.patch("/:id/tops-info", requireRole("tops"), async (c) => {
  const id = c.req.param("id");
  if (!await rrExists(id)) return c.json({ error: "RR not found" }, 404);

  const body = await c.req.json<{
    cr_number?: string;
    cr_executor?: string;
    cr_presentation_date?: string;
    planned_deployment?: string;
  }>();

  // Upsert — check-then-insert avoids MERGE syntax
  const exists = (await query("SELECT 1 FROM tops_deployment_info WHERE rr_id = ?", [id])).length > 0;
  if (!exists) {
    await query(
      "INSERT INTO tops_deployment_info (rr_id, cr_number, cr_executor, cr_presentation_date, planned_deployment) VALUES (?, '', '', '', '')",
      [id]
    );
  }

  const allowed = ["cr_number", "cr_executor", "cr_presentation_date", "planned_deployment"] as const;
  const sets: string[] = [];
  const vals: (string | null)[] = [];
  for (const key of allowed) {
    if (body[key] !== undefined) { sets.push(`${key} = ?`); vals.push(body[key] as string); }
  }

  if (sets.length > 0) {
    await query(`UPDATE tops_deployment_info SET ${sets.join(", ")} WHERE rr_id = ?`, [...vals, id]);
  }

  const updated = (await query<TopsRow>("SELECT * FROM tops_deployment_info WHERE rr_id = ?", [id]))[0];
  return c.json(updated);
});

export default tops;
