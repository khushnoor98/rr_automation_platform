import { describe, it, expect } from "vitest";
import { Hono } from "hono";
import { requireAuth, requireRole, canApproveStage, signToken, type JWTPayload } from "../middleware/auth.ts";

// No DB import here on purpose — requireRole/canApproveStage are pure auth logic,
// so this suite runs even when the Databricks-backed tests can't reach a warehouse.

const app = new Hono<{ Variables: { user: JWTPayload } }>();
app.use("*", requireAuth);
app.patch("/tops-info", requireRole("tops"), (c) => c.json({ ok: true }));
app.patch("/stages/:stageId", (c) =>
  canApproveStage(c.get("user").role, c.req.param("stageId"))
    ? c.json({ ok: true })
    : c.json({ error: "Forbidden" }, 403)
);

function tokenFor(role: string) {
  return signToken({ userId: "u1", username: role, role, name: role });
}

function patch(path: string, token?: string) {
  return app.request(path, {
    method: "PATCH",
    headers: token ? { "X-RR-Token": token } : {},
  });
}

describe("requireRole", () => {
  it("returns 401 with no token", async () => {
    expect((await patch("/tops-info")).status).toBe(401);
  });

  it("returns 403 when the role doesn't match", async () => {
    expect((await patch("/tops-info", tokenFor("developer"))).status).toBe(403);
  });

  it("returns 200 when the role matches", async () => {
    expect((await patch("/tops-info", tokenFor("tops"))).status).toBe(200);
  });

  it("admin always passes", async () => {
    expect((await patch("/tops-info", tokenFor("admin"))).status).toBe(200);
  });
});

describe("canApproveStage", () => {
  const cases: [string, string, boolean][] = [
    ["privacy", "privacy", true],
    ["developer", "privacy", false],
    ["tops", "privacy", false],
    ["rr-manager", "rr-team", true],
    ["rr-team", "rr-team", true],
    ["developer", "rr-team", false],
    ["privacy", "tops", false],
    ["tops", "tops", true],
    ["rr-team", "some-custom-stage", true],
    ["developer", "some-custom-stage", false],
  ];

  for (const [role, stageId, expected] of cases) {
    it(`${role} ${expected ? "can" : "cannot"} approve ${stageId}`, () => {
      expect(canApproveStage(role, stageId)).toBe(expected);
    });
  }

  it("admin can approve every stage", () => {
    expect(canApproveStage("admin", "privacy")).toBe(true);
    expect(canApproveStage("admin", "rr-team")).toBe(true);
    expect(canApproveStage("admin", "tops")).toBe(true);
    expect(canApproveStage("admin", "anything")).toBe(true);
  });

  it("via HTTP: full stage-role matrix", async () => {
    expect((await patch("/stages/privacy", tokenFor("privacy"))).status).toBe(200);
    expect((await patch("/stages/privacy", tokenFor("developer"))).status).toBe(403);
    expect((await patch("/stages/rr-team", tokenFor("rr-manager"))).status).toBe(200);
    expect((await patch("/stages/rr-team", tokenFor("rr-team"))).status).toBe(200);
    expect((await patch("/stages/tops", tokenFor("privacy"))).status).toBe(403);
    expect((await patch("/stages/tops", tokenFor("tops"))).status).toBe(200);
    expect((await patch("/stages/anything", tokenFor("admin"))).status).toBe(200);
  });
});
