// One-off backfill: masks the sample values already stored in rr_document_sections with the same
// rules the save route now enforces (shared/pii.ts). Dry-run by default; pass --apply to write.
//   cd server && node --experimental-strip-types --env-file=../.env scripts/mask-existing.ts [--apply]
// Reads as the app role with admin RLS context. Prints counts only, never the values themselves.
import { pool } from "../db/request-context.ts";
import { classifyColumns, maskSampleTable, SAMPLE_FIELD_KEYS, DICT_FIELD_KEYS } from "../../shared/pii.ts";
import { MASKING_REPORT_KEY } from "../lib/maskDocument.ts";

const apply = process.argv.includes("--apply");
const keys = [...SAMPLE_FIELD_KEYS, ...DICT_FIELD_KEYS];

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT set_config('app.current_user_id', $1, true)", ["00000000-0000-0000-0000-000000000000"]);
  await client.query("SELECT set_config('app.current_role', 'admin', true)");

  const { rows } = await client.query<{ rr_id: string; field_key: string; value: string; updated_by: string }>(
    "SELECT rr_id, field_key, value, updated_by FROM rr_document_sections WHERE field_key = ANY($1)", [keys]
  );
  const byRR = new Map<string, typeof rows>();
  for (const r of rows) byRR.set(r.rr_id, [...(byRR.get(r.rr_id) ?? []), r]);

  let totalValues = 0;
  for (const [rrId, fields] of byRR) {
    const get = (k: string) => fields.find((f) => f.field_key === k)?.value;
    const cols = classifyColumns(...DICT_FIELD_KEYS.map(get));
    const entries: unknown[] = [];
    let n = 0;
    for (const f of fields.filter((x) => (SAMPLE_FIELD_KEYS as readonly string[]).includes(x.field_key))) {
      const r = maskSampleTable(f.value, cols);
      entries.push(...r.report.map((e) => ({ ...e, field: f.field_key })));
      n += r.report.reduce((s, e) => s + e.count, 0);
      if (apply && r.value !== f.value) {
        await client.query("UPDATE rr_document_sections SET value = $1 WHERE rr_id = $2 AND field_key = $3", [r.value, rrId, f.field_key]);
      }
    }
    if (apply) {
      await client.query(
        `INSERT INTO rr_document_sections (rr_id, section, field_key, value, updated_by)
         VALUES ($1, 'masking', $2, $3, $4)
         ON CONFLICT (rr_id, field_key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [rrId, MASKING_REPORT_KEY, JSON.stringify({ at: new Date().toISOString(), total: n, entries, backfill: true }), fields[0].updated_by]
      );
    }
    totalValues += n;
    console.log(`${rrId}  tables=${fields.length}  values ${apply ? "masked" : "to mask"}=${n}${entries.some((e: any) => e.kind === "unparsed") ? "  (unparseable table left as-is)" : ""}`);
  }
  console.log(`${apply ? "APPLIED" : "DRY RUN"}: ${byRR.size} RRs with sample/dictionary tables, ${totalValues} values ${apply ? "masked" : "would be masked"}.`);
  await client.query(apply ? "COMMIT" : "ROLLBACK");
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  throw e;
} finally {
  client.release();
  await pool.end();
}
