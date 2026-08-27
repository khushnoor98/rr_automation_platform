import { describe, it, expect, beforeAll, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import { app } from "../app.ts";
import { seedIfEmpty } from "../db/client.ts";
import { JWT_SECRET } from "../middleware/auth.ts";

// Each test file gets its own :memory: DB (Vitest worker isolation).
// Seed once — argon2 hashing 6 users takes ~600ms, tests themselves are instant.
beforeAll(async () => {
  await seedIfEmpty();
}, 10_000);

// ── Helpers ───────────────────────────────────────────────────────────────────

function post(path: string, body: unknown) {
  return app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function get(path: string, token?: string) {
  return app.request(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

// ── POST /auth/login ──────────────────────────────────────────────────────────

describe("POST /auth/login", () => {
  it("returns 200 + token on valid credentials", async () => {
    const res = await post("/auth/login", { username: "developer", password: "dev123" });
    expect(res.status).toBe(200);
    const body = await res.json() as { token: string; role: string; username: string };
    expect(body.role).toBe("developer");
    expect(body.username).toBe("developer");
    expect(typeof body.token).toBe("string");
    expect(body.token.split(".")).toHaveLength(3); // valid JWT shape
  });

  it("returns 401 on wrong password", async () => {
    const res = await post("/auth/login", { username: "developer", password: "wrongpassword" });
    expect(res.status).toBe(401);
  });

  it("returns 401 on unknown username (no timing leak)", async () => {
    const res = await post("/auth/login", { username: "nobody", password: "irrelevant" });
    expect(res.status).toBe(401);
  });

  it("returns 400 when username is empty (Zod)", async () => {
    const res = await post("/auth/login", { username: "", password: "dev123" });
    expect(res.status).toBe(400);
  });

  it("returns 400 when password exceeds 256 chars (Zod)", async () => {
    const res = await post("/auth/login", { username: "developer", password: "x".repeat(257) });
    expect(res.status).toBe(400);
  });

  it("returns 400 when body is missing fields", async () => {
    const res = await post("/auth/login", {});
    expect(res.status).toBe(400);
  });
});

// ── GET /auth/me ──────────────────────────────────────────────────────────────

describe("GET /auth/me", () => {
  it("returns 200 + payload for a valid token", async () => {
    // Sign a token exactly as the login route does
    const token = jwt.sign(
      { userId: "u1", username: "developer", role: "developer", name: "Alex Dev" },
      JWT_SECRET,
      { expiresIn: "7d" }
    );
    const res = await get("/auth/me", token);
    expect(res.status).toBe(200);
    const body = await res.json() as { userId: string; role: string };
    expect(body.userId).toBe("u1");
    expect(body.role).toBe("developer");
  });

  it("returns 401 when Authorization header is missing", async () => {
    const res = await get("/auth/me");
    expect(res.status).toBe(401);
  });

  it("returns 401 for a malformed token", async () => {
    const res = await get("/auth/me", "not.a.real.token");
    expect(res.status).toBe(401);
  });

  it("returns 401 for a token signed with the wrong secret", async () => {
    const token = jwt.sign({ userId: "u1" }, "wrong-secret");
    const res = await get("/auth/me", token);
    expect(res.status).toBe(401);
  });

  // M6: RS256 is preferred once JWT_PUBLIC_KEY/JWT_PRIVATE_KEY are configured; the module
  // reads env at import time, so this exercises a freshly re-imported instance.
  it("signs and verifies with RS256 when a key pair is configured", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    vi.stubEnv("JWT_PUBLIC_KEY", publicKey.export({ type: "spki", format: "pem" }) as string);
    vi.stubEnv("JWT_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }) as string);
    vi.resetModules();

    const rs256Auth = await import("../middleware/auth.ts");
    const token = rs256Auth.signToken({ userId: "rs-user", username: "dev", role: "developer", name: "RS" });
    expect(token.split(".")).toHaveLength(3);
    expect(rs256Auth.verifyToken(token).userId).toBe("rs-user");

    vi.unstubAllEnvs();
    vi.resetModules();
  });
});
