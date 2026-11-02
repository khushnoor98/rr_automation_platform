import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import authRoutes  from "./routes/auth.ts";
import registryRoutes from "./routes/registry.ts";
import deploymentsRoutes from "./routes/deployments.ts";
import attachmentsRoutes from "./routes/attachments.ts";
import documentContextRoutes from "./routes/documentContext.ts";
import rrRoutes    from "./routes/rrs.ts";
import chatRoutes  from "./routes/chat.ts";
import teamsRoutes from "./routes/teams.ts";
import topsRoutes  from "./routes/tops.ts";
import arbRoutes   from "./routes/arb.ts";
import notifRoutes from "./routes/notifications.ts";
import agentsRoutes from "./routes/agents.ts";
import analyticsRoutes from "./routes/analytics.ts";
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

app.onError((err, c) => {
  console.error(`${c.req.method} ${c.req.path} failed:`, err);
  return c.json({ error: "Internal Server Error" }, 500);  // detail stays in the logs
});

app.route("/registry", registryRoutes);
app.route("/deployments", deploymentsRoutes);
app.route("/auth",  authRoutes);
app.route("/rrs",   rrRoutes);
app.route("/rrs",   attachmentsRoutes);
app.route("/rrs",   documentContextRoutes);
app.route("/rrs",   chatRoutes);
app.route("/rrs",   topsRoutes);
app.route("/teams", teamsRoutes);
app.route("/arb",              arbRoutes);
app.route("/notifications",    notifRoutes);
app.route("/approval-requests", approvalRequestsRouter);
app.route("/my-approvals",      myApprovalsRouter);
app.route("/agents",            agentsRoutes);
app.route("/analytics",         analyticsRoutes);

// Static serving is added by the entry point (index.ts)
