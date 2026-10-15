// RR Document tables are saved as one JSON string per field key (server: rr_document_sections),
// an array of rows keyed by column name. These helpers are the one place that format is read.

export type TableRow = Record<string, string>;

/** Parses a saved table value into rows shaped to `columns`; null when there is nothing usable. */
export function parseTableRows(value: string | undefined, columns: string[]): TableRow[] | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed.map((r) =>
      Object.fromEntries(columns.map((c) => [c, String((r as Record<string, unknown> | null)?.[c] ?? "")]))
    );
  } catch {
    return null;
  }
}

/** True when at least one cell in the saved table has text — an untouched empty row doesn't count. */
export function tableHasData(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const parsed: unknown = JSON.parse(value);
    return (
      Array.isArray(parsed) &&
      parsed.some((r) => r && typeof r === "object" && Object.values(r as Record<string, unknown>).some((v) => String(v ?? "").trim()))
    );
  } catch {
    return false;
  }
}

/** One line per non-empty row, e.g. for showing a table value inside a revision request. */
export function summarizeTable(value: string | undefined): string {
  if (!value) return "";
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return value;
    return parsed
      .map((r) =>
        Object.entries(r as Record<string, unknown>)
          .filter(([, v]) => String(v ?? "").trim())
          .map(([k, v]) => `${k}: ${v}`)
          .join(", ")
      )
      .filter(Boolean)
      .join("\n");
  } catch {
    return value;
  }
}
