// Sets REPLICA IDENTITY FULL on every base table in rr_portal, which Lakebase Change Data Feed
// needs (it logs the full old row for updates and deletes). Only the schema owner (the app role in
// .env) can alter only the tables it owns; the rest (owned by whoever ran the early migrations) are
// listed and must be altered by that owner, see scripts/replica-identity-owner.sql.
// Idempotent: tables already FULL are skipped. Dry run unless --apply is passed.
//   cd server && node --experimental-strip-types --env-file=../.env scripts/set-replica-identity.ts [--apply]
import { pool } from "../db/request-context.ts";

const apply = process.argv.includes("--apply");
try {
  const { rows } = await pool.query(
    `SELECT c.relname AS name, c.relreplident AS ident, (c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)) AS mine
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'rr_portal' AND c.relkind = 'r'
      ORDER BY c.relname`
  );
  const todo = rows.filter((r) => r.ident !== "f" && r.mine);
  const notMine = rows.filter((r) => r.ident !== "f" && !r.mine);
  if (notMine.length) console.log(`${notMine.length} tables are owned by another role and are skipped: ${notMine.map((r) => r.name).join(", ")}`);
  console.log(`${rows.length} tables in rr_portal, ${rows.filter((r) => r.ident === "f").length} already FULL, ${todo.length} to change:`);
  console.log(todo.map((r) => r.name).join(", ") || "(none)");
  if (!apply) console.log("dry run: pass --apply to change them");
  else {
    for (const r of todo) await pool.query(`ALTER TABLE rr_portal."${r.name}" REPLICA IDENTITY FULL`);
    const after = await pool.query(
      `SELECT count(*) FILTER (WHERE c.relreplident = 'f')::int AS full_count, count(*)::int AS total
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'rr_portal' AND c.relkind = 'r'`
    );
    console.log(`done: ${after.rows[0].full_count} of ${after.rows[0].total} tables are REPLICA IDENTITY FULL`);
    if (notMine.length) console.log("run scripts/replica-identity-owner.sql as the other owner for the skipped tables");
  }
} finally {
  await pool.end();
}
