import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, requireRole, type JWTPayload } from "../middleware/auth.ts";

const tops = new Hono<{ Variables: { user: JWTPayload } }>();
tops.use("*", requireAuth);

interface TopsRow {
  rr_id: string;
  cr_number: string | null;
  cr_executor: string | null;
  cr_presentation_date: string | null;
  planned_deployment: string | null;
}

async function rrExists(id: string) {
  return (await query("SELECT id FROM rrs WHERE id = ?", [id])).length > 0;
}

// ── GET /rrs/:id/tops-info ────────────────────────────────────────────────────

tops.get("/:id/tops-info", async (c) => {
  const id = c.req.param("id");
  if (!await rrExists(id)) return c.json({ error: "RR not found" }, 404);

  const rows = await query<TopsRow>("SELECT * FROM tops_deployment_info WHERE rr_id = ?", [id]);
  return c.json(rows[0] ?? { rr_id: id, cr_number: null, cr_executor: null, cr_presentation_date: null, planned_deployment: null });
});

// ── PATCH /rrs/:id/tops-info ──────────────────────────────────────────────────

tops.patch("/:id/tops-info", requireRole("tops"), async (c) => {
  const user = c.get("user");
  const id   = c.req.param("id");
  if (!await rrExists(id)) return c.json({ error: "RR not found" }, 404);

  const body = await c.req.json<{
    cr_number?: string;
    cr_executor?: string;
    cr_presentation_date?: string;
    planned_deployment?: string;
  }>();

  // §7: a BCR code is issued through the permanent bcr_codes ledger before it can ever be
  // written onto tops_deployment_info.cr_number (that column is a real FK to bcr_codes(cr_number)
  // now) — this is what actually enforces "cannot be reused," not just a UNIQUE on this table.
  if (body.cr_number) {
    // Saving the same code again for the same RR (editing the other fields) is not a reuse.
    const issued = (await query<{ rr_id: string }>("SELECT rr_id FROM bcr_codes WHERE cr_number = ?", [body.cr_number]))[0];
    if (issued && issued.rr_id !== id) {
      return c.json({ error: `BCR code ${body.cr_number} has already been issued and cannot be reused` }, 409);
    }
    if (!issued) {
      try {
        await query(
          "INSERT INTO bcr_codes (cr_number, rr_id, issued_by) VALUES (?, ?, ?)",
          [body.cr_number, id, user.userId]
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("duplicate key")) {
          return c.json({ error: `BCR code ${body.cr_number} has already been issued and cannot be reused` }, 409);
        }
        throw err;
      }
    }
  }

  // Upsert — check-then-insert avoids MERGE syntax
  const exists = (await query("SELECT 1 FROM tops_deployment_info WHERE rr_id = ?", [id])).length > 0;
  if (!exists) {
    await query("INSERT INTO tops_deployment_info (rr_id) VALUES (?)", [id]);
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
