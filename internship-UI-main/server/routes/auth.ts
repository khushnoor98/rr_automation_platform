import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { rateLimiter } from "hono-rate-limiter";
import { z } from "zod";
import { query } from "../db/client.ts";
import { signToken, verifyToken } from "../middleware/auth.ts";
import * as pw from "../lib/password.ts";
import { dbReady } from "../db/ready.ts";
import { wakeAgentApp } from "../lib/databricksAuth.ts";

const auth = new Hono();

const LoginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(256),
});

// ponytail: in-memory store — resets on restart and won't work across multiple processes.
// Replace keyGenerator's store with Redis (e.g. rate-limiter-flexible) if you run multiple instances.
const loginLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: process.env.E2E === "1" ? 10000 : 10, // ponytail: relaxed for E2E test runs
  standardHeaders: "draft-6",
  keyGenerator: (c) => c.req.header("x-forwarded-for") ?? "unknown",
});

// Pre-hash a dummy password at module load so we always run argon2.verify regardless of whether
// the username exists — prevents an attacker from timing the response to enumerate valid usernames.
const DUMMY_HASH = await pw.hash("__timing_safety_dummy__");

auth.post("/login", loginLimiter, zValidator("json", LoginSchema), async (c) => {
  // ponytail: 8s covers a cold Fluid instance's DDL init; Vercel's function timeout is 300s so this is safe headroom.
  const ready = await Promise.race([
    dbReady.then(() => true).catch(() => false),
    new Promise<false>(r => setTimeout(() => r(false), 8000)),
  ]);
  if (!ready) return c.json({ error: "Server initializing, try again in a moment" }, 503);

  const { username, password } = c.req.valid("json");

  const rows = await query<{ id: string; username: string; role: string; name: string; password: string }>(
    "SELECT id, username, role, name, password FROM users WHERE username = ?",
    [username]
  );
  const user = rows[0];

  // Always verify — even when user not found — to equalise response time
  const ok = await pw.verify(user?.password ?? DUMMY_HASH, password);

  if (!user || !ok) return c.json({ error: "Invalid credentials" }, 401);

  const payload = { userId: user.id, username: user.username, role: user.role, name: user.name };
  const token = signToken(payload);

  void wakeAgentApp(); // don't block login on rr-agent's cold start

  return c.json({ token, role: user.role, name: user.name, username: user.username });
});

// Verify a token and return its payload (used by frontend on page load)
auth.get("/me", async (c) => {
  const token = c.req.header("X-RR-Token") ?? c.req.header("Authorization")?.replace(/^Bearer /, "");
  if (!token) return c.json({ error: "Unauthorized" }, 401);
  try {
    return c.json(verifyToken(token));
  } catch {
    return c.json({ error: "Invalid token" }, 401);
  }
});

export default auth;
