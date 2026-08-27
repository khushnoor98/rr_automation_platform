import { describe, it, expect, beforeAll } from "vitest";
import jwt from "jsonwebtoken";
import { app } from "../app.ts";
import { seedIfEmpty } from "../db/client.ts";
import { JWT_SECRET } from "../middleware/auth.ts";

beforeAll(async () => {
  await seedIfEmpty();
}, 10_000);

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeToken(role = "developer", name = "Alex Dev", userId = "u1") {
  return jwt.sign({ userId, username: role, role, name }, JWT_SECRET, { expiresIn: "1h" });
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

// ── Auth guard ────────────────────────────────────────────────────────────────

describe("RR auth guard", () => {
  it("returns 401 on GET /rrs without token", async () => {
    const res = await app.request("/rrs");
    expect(res.status).toBe(401);
  });
});

// ── CRUD ──────────────────────────────────────────────────────────────────────

describe("RR CRUD", () => {
  const token = makeToken();
  let createdId: string;

  it("GET /rrs returns seeded RRs", async () => {
    const res = await app.request("/rrs", { headers: authHeaders(token) });
    expect(res.status).toBe(200);
    const body = await res.json() as unknown[];
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThan(0);
  });

  it("POST /rrs creates a new RR and returns 201", async () => {
    const res = await app.request("/rrs", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ title: "Test RR", type: "Minor RR" }),
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { id: string; title: string; stages: unknown[] };
    expect(body.title).toBe("Test RR");
    expect(typeof body.id).toBe("string");
    expect(Array.isArray(body.stages)).toBe(true);
    createdId = body.id;
  });

  it("POST /rrs returns 400 when title is missing", async () => {
    const res = await app.request("/rrs", {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ type: "Minor RR" }),
    });
    expect(res.status).toBe(400);
  });

  it("GET /rrs/:id returns the created RR with members and stages", async () => {
    const res = await app.request(`/rrs/${createdId}`, { headers: authHeaders(token) });
    expect(res.status).toBe(200);
    const body = await res.json() as { id: string; members: { developers: string[] }; stages: unknown[] };
    expect(body.id).toBe(createdId);
    expect(body.members).toHaveProperty("developers");
    expect(Array.isArray(body.stages)).toBe(true);
  });

  it("GET /rrs/:id returns 404 for unknown id", async () => {
    const res = await app.request("/rrs/NONEXISTENT", { headers: authHeaders(token) });
    expect(res.status).toBe(404);
  });

  it("PATCH /rrs/:id updates the title", async () => {
    const res = await app.request(`/rrs/${createdId}`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ title: "Updated Title" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { title: string };
    expect(body.title).toBe("Updated Title");
  });

  it("GET /rrs/:id/stages returns stages array", async () => {
    const res = await app.request(`/rrs/${createdId}/stages`, { headers: authHeaders(token) });
    expect(res.status).toBe(200);
    const body = await res.json() as { stage_id: string; status: string }[];
    expect(Array.isArray(body)).toBe(true);
    expect(body[0]).toHaveProperty("stage_id");
    expect(body[0]).toHaveProperty("status");
  });

  it("PATCH /rrs/:id/stages/:stageId updates stage status", async () => {
    const res = await app.request(`/rrs/${createdId}/stages/privacy`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ status: "approved" }),
    });
    expect(res.status).toBe(200);
    const stages = await res.json() as { stage_id: string; status: string }[];
    const privacy = stages.find((s) => s.stage_id === "privacy");
    expect(privacy?.status).toBe("approved");
  });

  it("PATCH /rrs/:id/stages/:stageId rejects invalid status", async () => {
    const res = await app.request(`/rrs/${createdId}/stages/privacy`, {
      method: "PATCH",
      headers: authHeaders(token),
      body: JSON.stringify({ status: "invalid-status" }),
    });
    expect(res.status).toBe(400);
  });

  it("DELETE /rrs/:id removes the RR", async () => {
    const res = await app.request(`/rrs/${createdId}`, {
      method: "DELETE",
      headers: authHeaders(token),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { deleted: string };
    expect(body.deleted).toBe(createdId);
  });

  it("GET /rrs/:id returns 404 after deletion", async () => {
    const res = await app.request(`/rrs/${createdId}`, { headers: authHeaders(token) });
    expect(res.status).toBe(404);
  });
});
