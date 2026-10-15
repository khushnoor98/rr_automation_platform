import { createMiddleware } from "hono/factory";
import jwt from "jsonwebtoken";
import { runWithRequestContext } from "../db/request-context.ts";

const _secret = process.env.JWT_SECRET;
const _publicKey = process.env.JWT_PUBLIC_KEY;
const _privateKey = process.env.JWT_PRIVATE_KEY;

if (!_publicKey && (!_secret || _secret.length < 32)) {
  // Don't crash — let the server start so health checks pass.
  // All JWT operations will fail until a real secret is injected.
  console.error("WARN: JWT_SECRET not set or too short — auth will be broken.");
}
export const JWT_SECRET: string = _secret ?? "";

// RS256 (asymmetric) is preferred once the keypair is provisioned; HS256 remains
// supported so tokens issued before the JWT_PUBLIC_KEY/JWT_PRIVATE_KEY rollout keep working.

export interface JWTPayload {
  userId: string;
  username: string;
  role: string;
  name: string;
}

export function signToken(payload: JWTPayload): string {
  return _privateKey
    ? jwt.sign(payload, _privateKey, { algorithm: "RS256", expiresIn: "7d" })
    : jwt.sign(payload, JWT_SECRET, { algorithm: "HS256", expiresIn: "7d" });
}

export function verifyToken(token: string): JWTPayload {
  if (_publicKey) {
    try {
      return jwt.verify(token, _publicKey, { algorithms: ["RS256"] }) as JWTPayload;
    } catch {
      if (!JWT_SECRET) throw new Error("RS256 verification failed");
      // fall through: HS256 token issued before the RS256 rollout (or private key not yet set)
    }
  }
  return jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] }) as JWTPayload;
}

// Attaches decoded token to c.var.user; returns 401 if missing/invalid
export const requireAuth = createMiddleware<{ Variables: { user: JWTPayload } }>(
  async (c, next) => {
    // ponytail: X-RR-Token instead of Authorization — Databricks Apps proxy strips Authorization
    const token = c.req.header("X-RR-Token") ?? c.req.header("Authorization")?.replace(/^Bearer /, "");
    if (!token) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    let payload: JWTPayload;
    try {
      payload = verifyToken(token);
    } catch {
      return c.json({ error: "Invalid or expired token" }, 401);
    }
    c.set("user", payload);
    // Every query for the rest of this request rides one identity-scoped transaction —
    // see db/request-context.ts and db/migrations/0003_row_level_security.sql.
    await runWithRequestContext({ userId: payload.userId, role: payload.role }, next);
  }
);

// Must run after requireAuth. admin always passes regardless of the listed roles.
export const requireRole = (...roles: string[]) =>
  createMiddleware<{ Variables: { user: JWTPayload } }>(async (c, next) => {
    const role = c.get("user")?.role;
    if (role !== "admin" && !roles.includes(role)) return c.json({ error: "Forbidden" }, 403);
    await next();
  });

// The 8 roles the JWT's `role` field may hold. `data-engineer` added per
// LAKEBASE_SCHEMA.md §16 (owns the entity_linking deployment stage below).
export const ROLES = [
  "developer", "pdm", "rr-manager", "rr-team", "privacy", "tops", "admin", "data-engineer",
] as const;
export type Role = (typeof ROLES)[number];

// Which roles may set each RR stage's status. This is the fallback used until the real
// server boots and loads the actual matrix from the `stage_role_permissions` table (see
// setStageRolePermissions below, called from db/client.ts at startup) — kept here, and kept
// a plain mutable object rather than a DB-backed lookup, so this stays pure sync logic with
// no DB dependency: unit tests (server/test/require-role.test.ts) exercise it directly
// without a database, and a real boot overwrites it with the table's live contents so an
// edit to that table takes effect without a code change or redeploy.
// admin always allowed, regardless of what's listed for a given stage.
export const STAGE_ROLES: Record<string, string[]> = {
  privacy: ["privacy"],
  "rr-team": ["rr-team", "rr-manager"],
  tops: ["tops"],
  pipeline_verification: ["rr-team"],
  entity_linking: ["data-engineer"],
  catalog_data_dictionary: ["pdm"],
  validation: ["rr-team"],
  close: ["rr-team"],
};

// Called once at server startup with stage_role_permissions' actual rows — replaces the
// hardcoded defaults above so the database becomes the real source of truth at runtime.
export function setStageRolePermissions(rows: { stage_id: string; role: string }[]) {
  const next: Record<string, string[]> = {};
  for (const { stage_id, role } of rows) {
    (next[stage_id] ??= []).push(role);
  }
  for (const key of Object.keys(STAGE_ROLES)) delete STAGE_ROLES[key];
  Object.assign(STAGE_ROLES, next);
}

export function canApproveStage(role: string, stageId: string): boolean {
  return role === "admin" || (STAGE_ROLES[stageId] ?? ["rr-team", "rr-manager"]).includes(role);
}
