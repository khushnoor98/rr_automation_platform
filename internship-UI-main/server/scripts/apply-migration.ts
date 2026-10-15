// Applies one migration file as the app role (the role in .env). Migrations are idempotent.
//   cd server && node --experimental-strip-types --env-file=../.env scripts/apply-migration.ts ../db/migrations/0011_pii_projection.sql
import { readFileSync } from "node:fs";
import { pool } from "../db/request-context.ts";

const file = process.argv[2];
if (!file) throw new Error("usage: apply-migration.ts <file.sql>");
try {
  await pool.query(readFileSync(file, "utf8"));
  console.log(`applied ${file}`);
} finally {
  await pool.end();
}
