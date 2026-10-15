import { parseTableRows } from "../app/components/shared/tableData";
import { looksLikePiiColumn, sampleValueKind, isMasked, isYes, classifyColumns, columnReason } from "../../shared/pii";
export { looksLikePiiColumn, sampleValueKind };

// Rule-based PII pre-check over the Infosec tab's two tables (Data Dictionary + Sample Data).
// It is a reviewer's aid, not a verdict: it flags what deserves a second look and says why. It
// can't know a column's real meaning, so it errs toward flagging and never blocks anything.

export interface PiiFinding {
  severity: "high" | "medium";
  where: string;     // "customer.email" or "Data Dictionary → mobile_no"
  message: string;
}

const DICT_COLS = ["Column", "Data Type", "Nullable", "Description", "PII Flag"];
const SAMPLE_COLS = ["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"];

export function scanPii(dictionary?: string, samples?: string): PiiFinding[] {
  const findings: PiiFinding[] = [];

  const cols = classifyColumns(dictionary);
  const dict = parseTableRows(dictionary, DICT_COLS) ?? [];
  const flagged = new Map<string, boolean>();
  for (const row of dict) {
    const col = row["Column"].trim();
    if (!col) continue;
    const yes = isYes(row["PII Flag"]);
    flagged.set(col.toLowerCase(), yes);
    if (!yes && looksLikePiiColumn(col) && !cols.overridden.has(col.toLowerCase())) {
      findings.push({ severity: "high", where: `Data Dictionary → ${col}`, message: `"${col}" looks like personal data but its PII Flag isn't Yes — its sample values are masked anyway. Set the flag, or set it to No and start Description with "Not PII: <reason>".` });
    }
    if (yes && !row["Description"].trim()) {
      findings.push({ severity: "medium", where: `Data Dictionary → ${col}`, message: `"${col}" is flagged PII but has no description — say why it is needed.` });
    }
  }

  const rows = parseTableRows(samples, SAMPLE_COLS) ?? [];
  for (const row of rows) {
    const table = row["Table Name"].trim();
    const col = row["Column Name"].trim();
    if (!col) continue;
    const where = table ? `${table}.${col}` : col;
    const values = ["Sample Value 1", "Sample Value 2", "Sample Value 3"].map((k) => row[k]).filter((v) => v.trim());
    const exposed = values.map(sampleValueKind).find(Boolean);
    if (exposed) {
      findings.push({ severity: "high", where, message: `A sample value in "${col}" looks like ${exposed} — it is masked when you save.` });
    } else if (columnReason(col, cols) && values.some((v) => !isMasked(v))) {
      findings.push({ severity: "medium", where, message: `"${col}" looks like personal data — its sample values are masked when you save.` });
    }
    if (flagged.get(col.toLowerCase()) === false && exposed) {
      findings.push({ severity: "high", where, message: `"${col}" is marked not-PII in the dictionary, yet its sample values look like personal data.` });
    }
  }

  // high before medium, otherwise in the order found
  return findings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1));
}
