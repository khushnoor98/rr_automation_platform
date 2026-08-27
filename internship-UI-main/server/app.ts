import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import authRoutes  from "./routes/auth.ts";
import rrRoutes    from "./routes/rrs.ts";
import chatRoutes  from "./routes/chat.ts";
import teamsRoutes from "./routes/teams.ts";
import topsRoutes  from "./routes/tops.ts";
import arbRoutes   from "./routes/arb.ts";
import notifRoutes from "./routes/notifications.ts";
import agentsRoutes from "./routes/agents.ts";
import { approvalRequestsRouter, myApprovalsRouter } from "./routes/approvals.ts";

export const app = new Hono();

// CORS only needed when frontend runs on a different origin (local dev)
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? "").split(",").filter(Boolean);
if (ALLOWED_ORIGINS.length > 0) {
  app.use("*", cors({
    origin: ALLOWED_ORIGINS,
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Authorization", "X-RR-Token", "Content-Type"],
    maxAge: 600,
  }));
}
app.use("*", logger());

app.get("/health", (c) => c.json({ ok: true, time: new Date().toISOString() }));

// Temporary diagnostic — remove after confirming env vars + DB reach the server
app.get("/debug", async (c) => {
  const host  = process.env.DATABRICKS_HOST ?? "(unset)";
  const token = process.env.DATABRICKS_TOKEN ?? "";
  const path  = process.env.DATABRICKS_SQL_PATH ?? "(unset)";
  const wh    = path.split("/").pop() ?? "(empty)";
  let sqlResult = "not attempted";
  try {
    const res = await fetch(
      `https://${host.replace(/^https?:\/\//, "")}/api/2.0/sql/statements`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ warehouse_id: wh, statement: "SELECT 1 AS ok", wait_timeout: "30s", on_wait_timeout: "CONTINUE" }),
      }
    );
    const j: any = await res.json();
    sqlResult = `HTTP ${res.status} state=${j?.status?.state} rows=${j?.result?.data_array?.length ?? "?"}`;
  } catch (e: any) {
    sqlResult = `fetch error: ${e?.message}`;
  }
  return c.json({
    host,
    token: token ? `${token.slice(0,6)}…${token.slice(-4)}` : "(unset)",
    wh_id: wh,
    schema: process.env.DATABRICKS_SCHEMA ?? "(unset)",
    sqlResult,
  });
});

app.route("/auth",  authRoutes);
app.route("/rrs",   rrRoutes);
app.route("/rrs",   chatRoutes);
app.route("/rrs",   topsRoutes);
app.route("/teams", teamsRoutes);
app.route("/arb",              arbRoutes);
app.route("/notifications",    notifRoutes);
app.route("/approval-requests", approvalRequestsRouter);
app.route("/my-approvals",      myApprovalsRouter);
app.route("/agents",            agentsRoutes);

// Static serving is added by the entry point (index.ts for local dev, Vercel CDN in prod)
