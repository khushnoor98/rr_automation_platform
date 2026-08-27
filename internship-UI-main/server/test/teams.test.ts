import { describe, it, expect, beforeAll } from "vitest";
import jwt from "jsonwebtoken";
import { app } from "../app.ts";
import { seedIfEmpty } from "../db/client.ts";
import { JWT_SECRET } from "../middleware/auth.ts";

beforeAll(async () => {
  await seedIfEmpty();
}, 10_000);

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeToken(userId: string, role = "developer", name = "Test User") {
  return jwt.sign({ userId, username: role, role, name }, JWT_SECRET, { expiresIn: "1h" });
}

function authJson(token: string) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Teams CRUD", () => {
  const ownerToken  = makeToken("u1");  // developer
  const otherToken  = makeToken("u2");  // pdm — different user
  let teamId: string;

  it("GET /teams returns the seeded default team for the owner", async () => {
    const res = await app.request("/teams", { headers: authJson(ownerToken) });
    expect(res.status).toBe(200);
    const body = await res.json() as unknown[];
    expect(Array.isArray(body)).toBe(true);
    // The seed inserts "Pipeline Team Alpha" owned by u1
    expect(body.length).toBeGreaterThan(0);
  });

  it("GET /teams returns empty array for a user with no teams", async () => {
    const res = await app.request("/teams", { headers: authJson(otherToken) });
    expect(res.status).toBe(200);
    const body = await res.json() as unknown[];
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBe(0);
  });

  it("POST /teams creates a team with members", async () => {
    const res = await app.request("/teams", {
      method: "POST",
      headers: authJson(ownerToken),
      body: JSON.stringify({
        name: "Alpha Squad",
        members: { developers: ["dev@a.com"], leads: ["lead@a.com"], pdms: [] },
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json() as { id: string; name: string; members: { developers: string[] } };
    expect(body.name).toBe("Alpha Squad");
    expect(body.members.developers).toContain("dev@a.com");
    teamId = body.id;
  });

  it("POST /teams returns 400 when name is missing", async () => {
    const res = await app.request("/teams", {
      method: "POST",
      headers: authJson(ownerToken),
      body: JSON.stringify({ name: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("DELETE /teams/:id succeeds for the owner", async () => {
    const res = await app.request(`/teams/${teamId}`, {
      method: "DELETE",
      headers: authJson(ownerToken),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { deleted: string };
    expect(body.deleted).toBe(teamId);
  });

  it("DELETE /teams/:id returns 403 for a different user", async () => {
    // Create a team as owner, try to delete as other
    const createRes = await app.request("/teams", {
      method: "POST",
      headers: authJson(ownerToken),
      body: JSON.stringify({ name: "Owner Only Team" }),
    });
    const created = await createRes.json() as { id: string };

    const deleteRes = await app.request(`/teams/${created.id}`, {
      method: "DELETE",
      headers: authJson(otherToken),
    });
    expect(deleteRes.status).toBe(403);
  });

  it("DELETE /teams/:id returns 404 for unknown team", async () => {
    const res = await app.request("/teams/nonexistent-uuid", {
      method: "DELETE",
      headers: authJson(ownerToken),
    });
    expect(res.status).toBe(404);
  });
});
