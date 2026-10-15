import {
  classifyColumns, maskSampleTable, SAMPLE_FIELD_KEYS, DICT_FIELD_KEYS, type MaskReportEntry,
} from "../../shared/pii.ts";

export const MASKING_REPORT_KEY = "masking-report";

export interface FieldMaskReport extends MaskReportEntry { field: string }
export interface MaskOutcome {
  fields: Record<string, string>;
  report: FieldMaskReport[];
  /** true when the save included at least one sample table (so the stored summary should refresh) */
  sawSamples: boolean;
}

/**
 * Masks PII in the sample tables of an incoming save, before anything is written. Columns are
 * classified from the payload's dictionaries, else from the stored ones (`loadStored`), so saving
 * only a sample table still honours what the dictionary says.
 */
export async function maskDocumentFields(
  fields: Record<string, string>,
  loadStored: () => Promise<Record<string, string>>,
): Promise<MaskOutcome> {
  const sampleKeys = SAMPLE_FIELD_KEYS.filter((k) => k in fields);
  if (!sampleKeys.length) return { fields, report: [], sawSamples: false };

  let dicts = DICT_FIELD_KEYS.map((k) => fields[k]);
  if (dicts.some((d) => d === undefined)) {
    const stored = await loadStored();
    dicts = DICT_FIELD_KEYS.map((k, i) => dicts[i] ?? stored[k]);
  }
  const cols = classifyColumns(...dicts);

  const out = { ...fields };
  const report: FieldMaskReport[] = [];
  for (const key of sampleKeys) {
    const r = maskSampleTable(fields[key], cols);
    out[key] = r.value;
    report.push(...r.report.map((e) => ({ ...e, field: key })));
  }
  return { fields: out, report, sawSamples: true };
}
