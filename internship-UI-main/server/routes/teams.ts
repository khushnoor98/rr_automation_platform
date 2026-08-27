import { Hono } from "hono";
import { query } from "../db/client.ts";
import { requireAuth, type JWTPayload } from "../middleware/auth.ts";

const teams = new Hono<{ Variables: { user: JWTPayload } }>();
teams.use("*", requireAuth);

interface TeamRow   { id: string; name: string; owner_id: string }
interface MemberRow { team_id: string; role: string; email: string }

async function membersForTeam(teamId: string) {
  const rows = await query<MemberRow>("SELECT role, email FROM saved_team_members WHERE team_id = ?", [teamId]);
  const out: Record<string, string[]> = { developers: [], leads: [], pdms: [] };
  for (const r of rows) {
    if      (r.role === "developer") out.developers.push(r.email);
    else if (r.role === "lead")      out.leads.push(r.email);
    else if (r.role === "pdm")       out.pdms.push(r.email);
  }
  return out;
}

async function enrichTeam(row: TeamRow) {
  return { ...row, members: await membersForTeam(row.id) };
}

// ── GET /teams ────────────────────────────────────────────────────────────────

teams.get("/", async (c) => {
  const user = c.get("user") as { userId: string };
  const rows = await query<TeamRow>(
    "SELECT id, name, owner_id FROM saved_teams WHERE owner_id = ? ORDER BY created_at ASC",
    [user.userId]
  );
  return c.json(await Promise.all(rows.map(enrichTeam)));
});

// ── POST /teams ───────────────────────────────────────────────────────────────

teams.post("/", async (c) => {
  const user = c.get("user") as { userId: string };
  const body = await c.req.json<{
    name: string;
    members?: { developers?: string[]; leads?: string[]; pdms?: string[] };
  }>();

  if (!body.name?.trim()) return c.json({ error: "name is required" }, 400);

  const id = crypto.randomUUID();
  await query("INSERT INTO saved_teams (id, name, owner_id, created_at) VALUES (?, ?, ?, unix_timestamp())", [id, body.name.trim(), user.userId]);

  if (body.members) {
    for (const e of body.members.developers ?? []) await query("INSERT INTO saved_team_members (team_id, role, email) VALUES (?, ?, ?)", [id, "developer", e]);
    for (const e of body.members.leads      ?? []) await query("INSERT INTO saved_team_members (team_id, role, email) VALUES (?, ?, ?)", [id, "lead",      e]);
    for (const e of body.members.pdms       ?? []) await query("INSERT INTO saved_team_members (team_id, role, email) VALUES (?, ?, ?)", [id, "pdm",       e]);
  }

  const created = (await query<TeamRow>("SELECT id, name, owner_id FROM saved_teams WHERE id = ?", [id]))[0];
  return c.json(await enrichTeam(created), 201);
});

// ── DELETE /teams/:id ─────────────────────────────────────────────────────────

teams.delete("/:id", async (c) => {
  const user = c.get("user") as { userId: string };
  const id   = c.req.param("id");

  const rows = await query<TeamRow>("SELECT owner_id FROM saved_teams WHERE id = ?", [id]);
  if (!rows[0]) return c.json({ error: "Team not found" }, 404);
  if (rows[0].owner_id !== user.userId) return c.json({ error: "Forbidden" }, 403);

  await query("DELETE FROM saved_team_members WHERE team_id = ?", [id]);
  await query("DELETE FROM saved_teams WHERE id = ?",             [id]);
  return c.json({ deleted: id });
});

export default teams;
