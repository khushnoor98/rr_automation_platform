// One rule set for "is this PII, and how do we mask it", used by the browser (pre-check) and the
// server (enforcement on save). Pure: no imports, no I/O, so it bundles into both.

export type PiiReason = "flag" | "name" | "pattern";
export type ValueKind = "email" | "pan" | "card" | "aadhaar" | "phone";

export interface MaskReportEntry {
  table: string;
  column: string;
  count: number;
  kind: ValueKind | "generic" | "unparsed";
  reason: PiiReason | "unparsed";
}

export const SAMPLE_VALUE_KEYS = ["Sample Value 1", "Sample Value 2", "Sample Value 3"] as const;

// Column-name tokens that usually mean personal data. Matched on whole tokens (split on _ - space
// and camelCase) so "panel" or "company" don't trip "pan" / "name".
const PII_TOKENS = new Set([
  "name", "fname", "lname", "firstname", "lastname", "fullname", "surname", "email", "mail", "phone", "mobile", "msisdn",
  "tel", "telephone", "ssn", "aadhaar", "aadhar", "pan", "dob", "birth", "birthdate", "address", "addr", "street", "pincode",
  "zip", "zipcode", "postal", "passport", "card", "cardno", "ccnum", "cvv", "account", "acct", "iban", "salary", "imsi", "imei", "gender",
]);
// A trailing token like these says the column describes the data rather than holding it
// ("account_type", "card_status"), so the name alone doesn't make it PII.
const BENIGN_SUFFIX = new Set(["type", "status", "flag", "count", "code", "category"]);

function tokens(column: string): string[] {
  return column
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function looksLikePiiColumn(column: string): boolean {
  const t = tokens(column);
  if (t.length > 1 && BENIGN_SUFFIX.has(t[t.length - 1])) return false;
  return t.some((x) => PII_TOKENS.has(x));
}

export const isYes = (v: string) => /^(y|yes|true|1)$/i.test(v.trim());
const isNo = (v: string) => /^(n|no|false|0)$/i.test(v.trim());
// An override needs a stated reason, not just any description: "Not PII: product first name".
const NOT_PII_REASON = /^\s*not\s+pii\s*[:\-–]\s*\S/i;

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

// A masked value ("a***@x.com", "XXXX-1234", "######") isn't exposing the original.
export const isMasked = (v: string) => /[*#•]|x{3,}/i.test(v);

export function valueKind(raw: string): ValueKind | null {
  const v = raw.trim();
  if (!v || isMasked(v)) return null;
  if (/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v)) return "email";
  if (/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v)) return "pan";
  const digits = v.replace(/[\s-]/g, "");
  if (/^\d+$/.test(digits)) {
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return "card";
    if (/^[2-9]\d{11}$/.test(digits)) return "aadhaar";
  }
  if (/^\+?\d[\d\s-]{8,}\d$/.test(v)) {
    const n = v.replace(/\D/g, "");
    if (n.length >= 10 && n.length <= 13) return "phone";
  }
  return null;
}

const KIND_TEXT: Record<ValueKind, string> = {
  email: "an email address",
  pan: "a PAN number",
  card: "a card number",
  aadhaar: "an Aadhaar-style ID",
  phone: "a phone number",
};
export const describeKind = (k: ValueKind) => KIND_TEXT[k];

/** What kind of personal data a sample value looks like, or null. */
export function sampleValueKind(raw: string): string | null {
  const k = valueKind(raw);
  return k ? KIND_TEXT[k] : null;
}

const lastDigits = (v: string, keep: number) => {
  const d = v.replace(/\D/g, "");
  return "*".repeat(Math.max(d.length - keep, 0)) + d.slice(-keep);
};

/** Format-preserving mask. `kind` null = a PII column whose value matches no pattern. */
export function maskValue(raw: string, kind: ValueKind | null): string {
  const v = raw.trim();
  switch (kind) {
    case "email": {
      const at = v.lastIndexOf("@");
      return `${v[0]}***${v.slice(at)}`;
    }
    case "phone":
    case "aadhaar":
      return lastDigits(v, 4);
    case "card": {
      // keep the separators, hide every digit but the last four
      let seen = 0;
      const total = v.replace(/\D/g, "").length;
      return v.replace(/\d/g, (d) => (++seen > total - 4 ? d : "*"));
    }
    case "pan":
      return `${v.slice(0, 2)}*****${v.slice(7)}`;
    default:
      return v.length <= 1 ? "*" : v[0] + "*".repeat(Math.min(v.length - 1, 7));
  }
}

function parseRows(value: string): Record<string, unknown>[] | null {
  try {
    const p: unknown = JSON.parse(value);
    return Array.isArray(p) ? (p as Record<string, unknown>[]) : null;
  } catch {
    return null;
  }
}

export interface PiiColumns {
  /** lower-cased column name → why it is treated as PII */
  pii: Map<string, PiiReason>;
  /** lower-cased column names the author un-flagged (PII Flag = No, Description = "Not PII: <reason>") */
  overridden: Set<string>;
}

/** Classifies columns from the data dictionaries' rows ({Column, "PII Flag", Description}). */
export function classifyColumns(...dictionaries: (string | undefined)[]): PiiColumns {
  const pii = new Map<string, PiiReason>();
  const overridden = new Set<string>();
  for (const d of dictionaries) {
    for (const row of (d ? parseRows(d) : null) ?? []) {
      const col = String(row?.["Column"] ?? "").trim().toLowerCase();
      if (!col) continue;
      const flag = String(row["PII Flag"] ?? "");
      if (isYes(flag)) { pii.set(col, "flag"); overridden.delete(col); }
      else if (isNo(flag) && NOT_PII_REASON.test(String(row["Description"] ?? "")) && looksLikePiiColumn(col) && !pii.has(col)) overridden.add(col);
    }
  }
  return { pii, overridden };
}

/** Reason a sample-table column is treated as PII, or null. */
export function columnReason(column: string, cols: PiiColumns): PiiReason | null {
  const c = column.trim().toLowerCase();
  const flagged = cols.pii.get(c);
  if (flagged) return flagged;
  if (looksLikePiiColumn(c) && !cols.overridden.has(c)) return "name";
  return null;
}

export interface MaskResult {
  value: string;
  report: MaskReportEntry[];
}

/**
 * Masks the sample values of one saved table (a JSON array of row objects). A value is masked when
 * its column is PII (flag or name) or when it looks like personal data whatever the column is
 * called. Idempotent; malformed input is returned untouched and reported as "unparsed".
 */
export function maskSampleTable(value: string, cols: PiiColumns): MaskResult {
  const rows = value ? parseRows(value) : null;
  if (!rows) {
    return { value, report: value.trim() ? [{ table: "", column: "", count: 0, kind: "unparsed", reason: "unparsed" }] : [] };
  }
  const counts = new Map<string, MaskReportEntry>();
  let changed = false;
  const out = rows.map((row) => {
    if (!row || typeof row !== "object") return row;
    const column = String(row["Column Name"] ?? "");
    const table = String(row["Table Name"] ?? "");
    const colReason = column.trim() ? columnReason(column, cols) : null;
    const next = { ...row };
    for (const k of SAMPLE_VALUE_KEYS) {
      const cell = row[k];
      if (typeof cell !== "string" || !cell.trim() || isMasked(cell)) continue;
      const kind = valueKind(cell);
      const reason: PiiReason | null = colReason ?? (kind ? "pattern" : null);
      if (!reason) continue;
      next[k] = maskValue(cell, kind);
      changed = true;
      const key = `${table}\u0000${column}\u0000${kind ?? "generic"}\u0000${reason}`;
      const e = counts.get(key);
      if (e) e.count++;
      else counts.set(key, { table, column, count: 1, kind: kind ?? "generic", reason });
    }
    return next;
  });
  return { value: changed ? JSON.stringify(out) : value, report: [...counts.values()] };
}

/** Table-typed field keys the server masks, and the dictionaries that classify their columns. */
export const SAMPLE_FIELD_KEYS = ["infosec-sample", "tbl-sample-data", "tbl-sample", "minor-sample", "bug-sample"] as const;
export const DICT_FIELD_KEYS = ["infosec-dict", "tbl-dict"] as const;
