import { query } from "../db/client.ts";
import { classifyColumns, columnReason, SAMPLE_FIELD_KEYS, DICT_FIELD_KEYS } from "../../shared/pii.ts";

export interface SampleRow {
  source_key: string; row_order: number; table_name: string; column_name: string;
  sample_value_1: string; sample_value_2: string; sample_value_3: string;
  is_pii: boolean; pii_reason: "flag" | "name" | null;
}
export interface DictRow {
  source_key: string; row_order: number; column_name: string; data_type: string;
  nullable: string; description: string; pii_flag: string;
}

const rowsOf = (v: string | undefined): Record<string, unknown>[] => {
  try {
    const p: unknown = v ? JSON.parse(v) : [];
    return Array.isArray(p) ? p.filter((r): r is Record<string, unknown> => !!r && typeof r === "object") : [];
  } catch {
    return [];
  }
};
const str = (v: unknown) => String(v ?? "");
const blank = (r: Record<string, unknown>) => Object.values(r).every((v) => !str(v).trim());

/** Typed rows for one RR from its stored document fields. Pure. Empty rows are skipped. */
export function projectDocument(stored: Record<string, string>): { samples: SampleRow[]; dicts: DictRow[] } {
  const cols = classifyColumns(...DICT_FIELD_KEYS.map((k) => stored[k]));
  const samples: SampleRow[] = [];
  for (const key of SAMPLE_FIELD_KEYS) {
    rowsOf(stored[key]).forEach((r, i) => {
      if (blank(r)) return;
      const column = str(r["Column Name"]);
      const reason = column.trim() ? columnReason(column, cols) : null;
      samples.push({
        source_key: key, row_order: i, table_name: str(r["Table Name"]), column_name: column,
        sample_value_1: str(r["Sample Value 1"]), sample_value_2: str(r["Sample Value 2"]), sample_value_3: str(r["Sample Value 3"]),
        // "pattern" is a per-value finding, not a column property, so a column is PII only by flag or name
        is_pii: reason !== null, pii_reason: reason === "flag" || reason === "name" ? reason : null,
      });
    });
  }
  const dicts: DictRow[] = [];
  for (const key of DICT_FIELD_KEYS) {
    rowsOf(stored[key]).forEach((r, i) => {
      if (blank(r)) return;
      dicts.push({
        source_key: key, row_order: i, column_name: str(r["Column"]), data_type: str(r["Data Type"]),
        nullable: str(r["Nullable"]), description: str(r["Description"]), pii_flag: str(r["PII Flag"]),
      });
    });
  }
  return { samples, dicts };
}

/** Rebuilds both typed tables for an RR from what is stored in rr_document_sections right now. */
export async function refreshProjection(rrId: string): Promise<{ samples: number; dicts: number }> {
  const keys = [...SAMPLE_FIELD_KEYS, ...DICT_FIELD_KEYS];
  const stored = Object.fromEntries((await query<{ field_key: string; value: string }>(
    `SELECT field_key, value FROM rr_document_sections WHERE rr_id = ? AND field_key IN (${keys.map(() => "?").join(",")})`, [rrId, ...keys]
  )).map((d) => [d.field_key, d.value]));
  const { samples, dicts } = projectDocument(stored);

  await query("DELETE FROM rr_sample_rows WHERE rr_id = ?", [rrId]);
  await query("DELETE FROM rr_dictionary_rows WHERE rr_id = ?", [rrId]);
  if (samples.length) {
    await query(
      `INSERT INTO rr_sample_rows (rr_id, source_key, row_order, table_name, column_name, sample_value_1, sample_value_2, sample_value_3, is_pii, pii_reason)
       SELECT ?::uuid, source_key, row_order, table_name, column_name, sample_value_1, sample_value_2, sample_value_3, is_pii, pii_reason
       FROM jsonb_to_recordset(?::jsonb) AS x(source_key text, row_order int, table_name text, column_name text,
         sample_value_1 text, sample_value_2 text, sample_value_3 text, is_pii boolean, pii_reason text)`,
      [rrId, JSON.stringify(samples)]
    );
  }
  if (dicts.length) {
    await query(
      `INSERT INTO rr_dictionary_rows (rr_id, source_key, row_order, column_name, data_type, nullable, description, pii_flag)
       SELECT ?::uuid, source_key, row_order, column_name, data_type, nullable, description, pii_flag
       FROM jsonb_to_recordset(?::jsonb) AS x(source_key text, row_order int, column_name text, data_type text,
         nullable text, description text, pii_flag text)`,
      [rrId, JSON.stringify(dicts)]
    );
  }
  return { samples: samples.length, dicts: dicts.length };
}
