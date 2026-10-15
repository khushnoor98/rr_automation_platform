// Lets the Postgres role Unity Catalog connects as (the catalog owner's role) read ONLY the two typed
// PII tables. Only the schema's owner (the app role in .env) can grant this. Idempotent.
//   cd server && node --experimental-strip-types --env-file=../.env scripts/grant-uc-reader.ts "shravanidhus1@gmail.com"
import { pool } from "../db/request-context.ts";

const role = process.argv[2];
if (!role || /["\\]/.test(role)) throw new Error("usage: grant-uc-reader.ts <postgres role>");
const q = `"${role}"`;
try {
  await pool.query(`GRANT USAGE ON SCHEMA rr_portal TO ${q}`);
  await pool.query(`GRANT SELECT ON rr_portal.rr_sample_rows, rr_portal.rr_dictionary_rows TO ${q}`);
  console.log(`granted USAGE on rr_portal and SELECT on rr_sample_rows, rr_dictionary_rows to ${role}`);
} finally {
  await pool.end();
}
