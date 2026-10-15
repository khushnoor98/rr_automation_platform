// Live check of the typed projection (migration 0011) through the running backend + direct SQL.
//   cd server && node --experimental-strip-types --env-file=../.env scripts/check-projection.ts
import { pool } from "../db/request-context.ts";

const BASE = process.env.BASE ?? "http://localhost:3001";
let fails = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const call = async (method: string, path: string, body?: unknown, token?: string) => {
  const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(token ? { "X-RR-Token": token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const sample = (rows: Record<string, string>[]) => JSON.stringify(rows.map((r) => ({ "Table Name": "cust", "Column Name": "", "Sample Value 1": "", "Sample Value 2": "", "Sample Value 3": "", ...r })));
const sql = async (q: string, p: unknown[]) => {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT set_config('app.current_user_id', $1, true)", ["00000000-0000-0000-0000-000000000000"]);
    await c.query("SELECT set_config('app.current_role', 'admin', true)");
    const r = await c.query(q, p);
    await c.query("ROLLBACK");
    return r.rows;
  } finally { c.release(); }
};

const t = (await call("POST", "/auth/login", { username: "developer", password: "dev123" })).json.token;
const rr = (await call("POST", "/rrs", { title: "projection live check (auto-deleted)" }, t)).json;
try {
  await call("PATCH", `/rrs/${rr.id}`, { form_data: {
    "infosec-dict": JSON.stringify([{ Column: "nick", "Data Type": "string", Nullable: "no", Description: "", "PII Flag": "Yes" }]),
    "infosec-sample": sample([
      { "Column Name": "customer_email", "Sample Value 1": "a.person@example.com" },
      { "Column Name": "nick", "Sample Value 1": "Bobby" },
      { "Column Name": "amount", "Sample Value 1": "42" },
    ]),
  } }, t);
  let rows = await sql("SELECT column_name, sample_value_1, is_pii, pii_reason FROM rr_sample_rows WHERE rr_id = $1 ORDER BY row_order", [rr.id]);
  ok(rows.length === 3, "3 sample rows projected");
  ok(rows[0].sample_value_1 === "a***@example.com" && rows[0].is_pii && rows[0].pii_reason === "name", "email row: masked value, is_pii by name");
  ok(rows[1].sample_value_1 === "B****" && rows[1].pii_reason === "flag", "flagged column: masked value, reason flag");
  ok(rows[2].sample_value_1 === "42" && !rows[2].is_pii && rows[2].pii_reason === null, "non-PII column: not PII");
  ok(!JSON.stringify(rows).includes("a.person@example.com"), "original email is not in the typed table");
  const d = await sql("SELECT column_name, pii_flag FROM rr_dictionary_rows WHERE rr_id = $1", [rr.id]);
  ok(d.length === 1 && d[0].column_name === "nick" && d[0].pii_flag === "Yes", "dictionary row projected");

  // a dictionary-only save relabels the existing sample rows
  await call("PATCH", `/rrs/${rr.id}`, { form_data: { "infosec-dict": JSON.stringify([{ Column: "amount", "Data Type": "int", Nullable: "no", Description: "", "PII Flag": "Yes" }]) } }, t);
  rows = await sql("SELECT column_name, is_pii, pii_reason FROM rr_sample_rows WHERE rr_id = $1 ORDER BY row_order", [rr.id]);
  ok(rows[2].is_pii && rows[2].pii_reason === "flag" && !rows[1].pii_reason, "dictionary-only save re-labels sample rows");

  // emptying a table removes its rows
  await call("PATCH", `/rrs/${rr.id}`, { form_data: { "infosec-sample": JSON.stringify([]) } }, t);
  rows = await sql("SELECT 1 FROM rr_sample_rows WHERE rr_id = $1", [rr.id]);
  ok(rows.length === 0, "clearing the sample table clears its typed rows");
} finally {
  console.log("cleanup:", (await call("DELETE", `/rrs/${rr.id}`, undefined, t)).status);
  const left = await sql("SELECT (SELECT count(*) FROM rr_sample_rows WHERE rr_id = $1) a, (SELECT count(*) FROM rr_dictionary_rows WHERE rr_id = $1) b", [rr.id]);
  ok(Number(left[0].a) + Number(left[0].b) === 0, "deleting the RR cascades to the typed tables");
  await pool.end();
}
process.exit(fails ? 1 : 0);
