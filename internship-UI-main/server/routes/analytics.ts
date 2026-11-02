import { Hono } from "hono";
import { getAppServiceToken } from "../lib/databricksAuth.ts";
import { requireAuth, requireRole, type JWTPayload } from "../middleware/auth.ts";

const analytics = new Hono<{ Variables: { user: JWTPayload } }>();
analytics.use("*", requireAuth);

// The AI/BI dashboards built over the Gold layer (analytics/build_dashboard.py). They live in the
// Databricks workspace, so the portal links out to them; ids can be overridden per environment.
// A published dashboard shows every page it has, so a role that should see fewer pages gets its own dashboard
// (built from the same generator with `manager`), and the server only ever hands out the one for the caller's role.
const DASHBOARDS = [
  {
    key: "v2",
    roles: ["admin"],
    name: "RR Analytics v2",
    description: "In flight, overdue and at-risk RRs, queue ageing by team, rework, and post-deployment follow-up.",
    id: process.env.ANALYTICS_DASHBOARD_V2_ID ?? "01f1d1d04ba510f0820d6244e15d8889",
  },
  {
    key: "manager",
    roles: ["rr-manager"],
    name: "RR Analytics: RR Manager",
    description: "In flight, overdue and at-risk RRs, queue ageing by team, and post-deployment follow-up.",
    id: process.env.ANALYTICS_DASHBOARD_MANAGER_ID ?? "01f1d43caaf213a8be32b0c3af6d8a32",
  },
];

function workspaceUrl(): string | null {
  const host = process.env.DATABRICKS_HOST?.trim();
  if (!host) return null;
  return (/^https?:\/\//.test(host) ? host : `https://${host}`).replace(/\/$/, "");
}

// GET /analytics/dashboards — Super Admin gets the full dashboard, RR Manager the manager one
analytics.get("/dashboards", requireRole("rr-manager"), (c) => {
  const base = workspaceUrl();
  const role = c.get("user").role;
  return c.json(DASHBOARDS.filter((d) => d.roles.includes(role)).map(({ id, roles: _roles, ...d }) => ({ ...d, url: base ? `${base}/dashboardsv3/${id}/published` : null, embedUrl: base ? `${base}/embed/dashboardsv3/${id}` : null })));
});

// ── Demo RRs for the Admin Overview ──────────────────────────────────────────
// The same generated RRs the dashboard is built on (rr_analytics.gold, is_seed), one row per RR with
// where each review stage stands, so the admin table and the dashboard tell the same story.

const WAREHOUSE_ID = process.env.ANALYTICS_WAREHOUSE_ID ?? "9f39bd4b7269d72a";

const DEMO_RRS_SQL = `
SELECT f.display_id, f.title, f.rr_type, f.rr_state, f.owner_name,
       CAST(f.submitted_at AS STRING) AS submitted_at, CAST(f.went_live_at AS STRING) AS went_live_at,
       MAX(CASE WHEN s.stage_id = 'rr-team' THEN s.status END) AS rr_team_status,
       MAX(CASE WHEN s.stage_id = 'privacy' THEN s.status END) AS privacy_status,
       MAX(CASE WHEN s.stage_id = 'tops'    THEN s.status END) AS tops_status
FROM rr_analytics.gold.fact_rr f
LEFT JOIN rr_analytics.gold.fact_stage_status s ON s.rr_id = f.rr_id
WHERE f.is_seed
GROUP BY f.display_id, f.title, f.rr_type, f.rr_state, f.owner_name, f.submitted_at, f.went_live_at
ORDER BY f.submitted_at DESC`;

let demoCache: { at: number; rows: Record<string, string | null>[] } | null = null;

async function runSql(statement: string): Promise<Record<string, string | null>[]> {
  const base = workspaceUrl();
  const token = await getAppServiceToken();
  if (!base || !token) throw new Error("Databricks host or credentials are not configured");
  const res = await fetch(`${base}/api/2.0/sql/statements/`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ warehouse_id: WAREHOUSE_ID, statement, wait_timeout: "50s", format: "JSON_ARRAY", disposition: "INLINE" }),
  });
  if (!res.ok) throw new Error(`SQL warehouse request failed (${res.status})`);
  const body = (await res.json()) as {
    status: { state: string; error?: { message?: string } };
    manifest?: { schema: { columns: { name: string }[] } };
    result?: { data_array?: (string | null)[][] };
  };
  if (body.status.state !== "SUCCEEDED") throw new Error(body.status.error?.message ?? `SQL statement ${body.status.state}`);
  const cols = body.manifest?.schema.columns.map((c) => c.name) ?? [];
  return (body.result?.data_array ?? []).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
}

// GET /analytics/demo-rrs — Super Admin and RR Manager
analytics.get("/demo-rrs", requireRole("rr-manager"), async (c) => {
  try {
    if (!demoCache || Date.now() - demoCache.at > 60_000) demoCache = { at: Date.now(), rows: await runSql(DEMO_RRS_SQL) };
    return c.json(demoCache.rows);
  } catch (err) {
    console.error("demo-rrs failed:", err);
    return c.json({ error: "Could not read the demo data" }, 502);
  }
});

export default analytics;
