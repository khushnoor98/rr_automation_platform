import { createMiddleware } from "hono/factory";
import jwt from "jsonwebtoken";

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
    try {
      c.set("user", verifyToken(token));
      await next();
    } catch {
      return c.json({ error: "Invalid or expired token" }, 401);
    }
  }
);

// Must run after requireAuth. admin always passes regardless of the listed roles.
export const requireRole = (...roles: string[]) =>
  createMiddleware<{ Variables: { user: JWTPayload } }>(async (c, next) => {
    const role = c.get("user")?.role;
    if (role !== "admin" && !roles.includes(role)) return c.json({ error: "Forbidden" }, 403);
    await next();
  });

// Which roles may set each RR approval stage's status. admin always allowed.
export const STAGE_ROLES: Record<string, string[]> = {
  privacy: ["privacy"],
  "rr-team": ["rr-team", "rr-manager"],
  tops: ["tops"],
};
export function canApproveStage(role: string, stageId: string): boolean {
  return role === "admin" || (STAGE_ROLES[stageId] ?? ["rr-team", "rr-manager"]).includes(role);
}
