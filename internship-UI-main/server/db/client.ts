import * as pw from "../lib/password.ts";
import { setStageRolePermissions } from "../middleware/auth.ts";
import { pool, scopedQuery } from "./request-context.ts";

// ── Public API ────────────────────────────────────────────────────────────────

// Translates today's `?` positional placeholders (a holdover from the old
// Databricks SQL Statements REST client) to Postgres's `$1, $2, ...` — kept so
// existing route files don't all need their placeholder syntax rewritten in
// the same pass as the connection-layer swap.
function toPositional(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export async function query<T = Record<string, unknown>>(
  sql: string,
  params: (string | number | boolean | null | Buffer)[] = []
): Promise<T[]> {
  // Inside a request (see middleware/auth.ts's requireAuth), every query rides the same
  // transaction-bound, identity-scoped connection so the RLS policies in
  // db/migrations/0003_row_level_security.sql see who's asking. Outside a request (startup,
  // seeding, tests) there's no such context — falls back to the plain pool, same as before.
  const positional = toPositional(sql);
  const scoped = await scopedQuery(positional, params);
  if (scoped) return scoped.rows as T[];
  const res = await pool.query(positional, params);
  return res.rows as T[];
}

// ── Schema readiness ──────────────────────────────────────────────────────────
//
// DDL is no longer created here — the rr_portal schema and all ~57 tables are
// owned by db/migrations/*.sql, applied once, directly against Lakebase. This
// just confirms the connection (and that schema) is actually reachable before
// the rest of boot proceeds.

export async function initSchema() {
  await pool.query("SELECT 1");
  const rows = await pool.query(
    "SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = 'rr_portal'"
  );
  const count = Number(rows.rows[0]?.c ?? 0);
  if (count === 0) {
    throw new Error(
      "rr_portal schema has no tables — run db/migrations/0001_lakebase_schema.sql and " +
      "0002_legacy_tables.sql against Lakebase before starting the server."
    );
  }
  console.log(`✓ Connected to Lakebase — rr_portal has ${count} tables/views`);
}

// ── Seed helpers ──────────────────────────────────────────────────────────────

export async function seedIfEmpty() {
  const rows = await query<{ c: number }>("SELECT COUNT(*) AS c FROM users");
  if (Number(rows[0]?.c) > 0) return;

  const USERS: [string, string, string, string][] = [
    ["developer",   "developer",    "Alex Dev",       "dev123"],
    ["pdm",         "pdm",          "Priya PDM",      "pdm123"],
    ["rr-manager",  "rr-manager",   "Morgan Mgr",     "mgr123"],
    ["rr-team",     "rr-team",      "Sam RR",         "team123"],
    ["privacy",     "privacy",      "Casey Privacy",  "priv123"],
    ["tops",        "tops",         "Taylor TOPs",    "tops123"],
    ["data-engineer","data-engineer","Devon DataEng", "data123"],
  ];

  for (const [username, role, name, plain] of USERS) {
    const hashed = await pw.hash(plain);
    await query(
      "INSERT INTO users (id, username, role, name, password, email) VALUES (gen_random_uuid(), ?, ?, ?, ?, ?)",
      [username, role, name, hashed, `${username}@rrportal.demo`]
    );
  }

  console.log("✓ DB seeded with demo users (hashed passwords)");
}

export async function ensureAdminUser() {
  const rows = await query<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE username = 'admin'");
  if (Number(rows[0]?.c) > 0) return;
  const hashed = await pw.hash("admin123");
  await query(
    "INSERT INTO users (id, username, role, name, password, email) VALUES (gen_random_uuid(), ?, ?, ?, ?, ?)",
    ["admin", "admin", "System Admin", hashed, "admin@rrportal.demo"]
  );
  console.log("✓ Admin user added");
}

// The rest of the old demo seed data (RR lifecycle rows, My Approvals sample
// data) targeted the pre-Lakebase rrs shape directly — form_data blob, a
// `type` column with values like "Standard RR", completion as a stored INT,
// approval stages seeded Privacy-first. None of that matches the new schema
// (typed rrs columns, rr_type enum, computed completion, rr-team-first stage
// order, §15's release-form gate before display_id is even minted). Rewriting
// this seed data belongs to the data-migration step, not this connection-layer
// swap — left as explicit no-ops here rather than seeding data that would
// violate the new schema's constraints.

export async function ensureMyApprovalsSeeded() {
  console.log("… ensureMyApprovalsSeeded: skipped — needs a rewrite against the new schema (data-migration step)");
}

export async function ensureRRsSeeded() {
  console.log("… ensureRRsSeeded: skipped — needs a rewrite against the new schema (data-migration step)");
}

// No-op: chat_messages was created with sender_id/sender_name/sender_role from
// the start in db/migrations/0002_legacy_tables.sql — there's no pre-migration
// deployment on Lakebase for this forward-migration to apply to.
export async function ensureChatSenderColumns() {}

// Makes stage_role_permissions the real, live source of truth for canApproveStage — see the
// comment on STAGE_ROLES in middleware/auth.ts for why the table isn't queried per-check.
export async function loadStageRolePermissions() {
  const rows = await query<{ stage_id: string; role: string }>(
    "SELECT stage_id, role FROM stage_role_permissions"
  );
  setStageRolePermissions(rows);
  console.log(`✓ Loaded stage_role_permissions — ${rows.length} rows`);
}

export async function migratePasswordsIfNeeded() {
  const users = await query<{ id: string; password: string }>("SELECT id, password FROM users");

  // argon2 hashes can't be verified by bcrypt — delete and re-seed with bcrypt hashes
  if (users.some(u => u.password.startsWith("$argon2"))) {
    await query("DELETE FROM users");
    await seedIfEmpty();
    console.log("✓ Migrated argon2 → bcrypt: re-seeded users");
    return;
  }

  // Migrate any plaintext passwords (not yet hashed)
  const plaintext = users.filter(u => !u.password.startsWith("$2b$"));
  if (plaintext.length === 0) return;
  for (const u of plaintext) {
    const hashed = await pw.hash(u.password);
    await query("UPDATE users SET password = ? WHERE id = ?", [hashed, u.id]);
  }
  console.log(`✓ Migrated ${plaintext.length} plaintext password(s) to bcrypt`);
}
