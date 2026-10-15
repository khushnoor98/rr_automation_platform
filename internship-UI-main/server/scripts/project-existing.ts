// One-off backfill of rr_sample_rows / rr_dictionary_rows (migration 0011) for every stored RR.
//   cd server && node --experimental-strip-types --env-file=../.env scripts/project-existing.ts
import { pool } from "../db/request-context.ts";
import { runWithRequestContext } from "../db/request-context.ts";
import { refreshProjection } from "../lib/projectSamples.ts";
import { query } from "../db/client.ts";

try {
  await runWithRequestContext({ userId: "00000000-0000-0000-0000-000000000000", role: "admin" }, async () => {
    const rrs = await query<{ rr_id: string }>("SELECT DISTINCT rr_id FROM rr_document_sections WHERE field_key LIKE '%-sample%' OR field_key LIKE '%-dict'");
    let s = 0, d = 0;
    for (const { rr_id } of rrs) { const r = await refreshProjection(rr_id); s += r.samples; d += r.dicts; console.log(`${rr_id}  sample rows=${r.samples}  dictionary rows=${r.dicts}`); }
    console.log(`projected ${rrs.length} RRs: ${s} sample rows, ${d} dictionary rows`);
  });
} finally {
  await pool.end();
}
