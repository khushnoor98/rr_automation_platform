import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

// Facts the RR Document used to show as static "auto-filled from CMDB" captions, derived instead
// from what the portal actually holds for this RR: its source-access requests and their owners,
// the Impact / Business approvals, the parent RR, and the linked use case / ARB.
const documentContext = new Hono<{ Variables: { user: JWTPayload } }>();
documentContext.use("*", requireAuth);

interface SourceRow { path: string; owner: string | null; status: string | null; justification: string | null; requested: boolean }

const titleCase = (s: string | null | undefined) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "Pending");

documentContext.get("/:id/document-context", async (c) => {
  const id = c.req.param("id");

  // RLS on rrs doubles as the access check: an RR the caller can't see returns no row.
  const rr = (await query<{ arb_number: string | null; parent_business_use_case: string | null; parent_display_id: string | null }>(
    `SELECT r.arb_number, r.parent_business_use_case, p.display_id AS parent_display_id
     FROM rrs r LEFT JOIN rrs p ON p.id = r.parent_rr_id WHERE r.id = ?`, [id]
  ))[0];
  if (!rr) return c.json({ error: "Not found" }, 404);

  // Source tables the developer listed (Approvals -> Source Approval)…
  const listed = await query<{ status: string | null; data: Record<string, unknown> | null }>(
    "SELECT status, data FROM approval_requests WHERE rr_id = ? AND type = 'source' ORDER BY created_at", [id]
  );
  // …and the database owners' decisions on access requests made for this RR.
  const decisions = await query<{ path: string; status: string; owner_name: string }>(
    `SELECT d.path, s.status, u.name AS owner_name
     FROM source_access_requests s JOIN owned_databases d ON d.id = s.db_id JOIN users u ON u.id = d.owner_id
     WHERE s.rr_id = ?`, [id]
  );
  const owners = await query<{ path: string; owner_name: string }>(
    "SELECT d.path, u.name AS owner_name FROM owned_databases d JOIN users u ON u.id = d.owner_id"
  );
  const norm = (p: string) => p.trim().toLowerCase();

  const sources: SourceRow[] = listed.map((r) => {
    const d = r.data ?? {};
    const path = String(d.path ?? "");
    const decision = decisions.find((x) => norm(x.path) === norm(path));
    const knownOwner = owners.find((x) => norm(x.path) === norm(path))?.owner_name;
    const typed = typeof d.owner === "string" && d.owner !== "Unknown" ? d.owner : null;
    return {
      path,
      owner: decision?.owner_name ?? knownOwner ?? typed,
      status: titleCase(decision?.status ?? r.status),
      justification: typeof d.justification === "string" ? d.justification : null,
      requested: Boolean(d.requestSent) || Boolean(decision),
    };
  });

  const approvals = await query<{ type: string; status: string | null }>(
    "SELECT type, status FROM approval_requests WHERE rr_id = ? AND type IN ('impact', 'business')", [id]
  );
  const countOf = (type: string) => {
    const rows = approvals.filter((a) => a.type === type);
    return { total: rows.length, approved: rows.filter((a) => /^approved$/i.test(a.status ?? "")).length };
  };

  const useCase = (await query<{ use_case_number: string; title: string }>(
    `SELECT l.use_case_number, u.title FROM rr_use_case_link l JOIN use_cases u ON u.use_case_number = l.use_case_number WHERE l.rr_id = ?`, [id]
  ))[0] ?? null;
  const arbRow = rr.arb_number
    ? (await query<{ arb_number: string; name: string; status: string | null; schedule_date: string | null; data: Record<string, unknown> | null }>(
        "SELECT arb_number, name, status, schedule_date, data FROM arbs WHERE arb_number = ?", [rr.arb_number]
      ))[0] ?? null
    : null;
  // attendees / host / lead live in the ARB's stored form data (ARBNumberPage); read-only here
  const arb = arbRow && {
    arb_number: arbRow.arb_number, name: arbRow.name, status: arbRow.status, schedule_date: arbRow.schedule_date,
    attendees: Array.isArray(arbRow.data?.attendees) ? (arbRow.data.attendees as unknown[]).map(String) : [],
    host: typeof arbRow.data?.host === "string" ? arbRow.data.host : null,
    dev_lead: typeof arbRow.data?.devLead === "string" ? arbRow.data.devLead : null,
  };

  return c.json({
    sources,
    impact: countOf("impact"),
    business: countOf("business"),
    parent: { rr_display_id: rr.parent_display_id, business_use_case: rr.parent_business_use_case },
    use_case: useCase,
    arb,
  });
});

export default documentContext;
