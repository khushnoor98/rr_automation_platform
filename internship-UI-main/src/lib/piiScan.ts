import { parseTableRows } from "../app/components/shared/tableData";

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

// Column-name tokens that usually mean personal data. Matched on whole tokens (split on _ - space
// and camelCase) so "panel" or "company" don't trip "pan" / "name".
const PII_TOKENS = new Set([
  "name", "fname", "lname", "firstname", "lastname", "fullname", "surname", "email", "mail", "phone", "mobile", "msisdn",
  "tel", "telephone", "ssn", "aadhaar", "aadhar", "pan", "dob", "birth", "birthdate", "address", "addr", "street", "pincode",
  "zip", "zipcode", "postal", "passport", "card", "cardno", "ccnum", "cvv", "account", "acct", "iban", "salary", "imsi", "imei", "gender",
]);

const isYes = (v: string) => /^(y|yes|true|1)$/i.test(v.trim());

function tokens(column: string): string[] {
  return column
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}
export const looksLikePiiColumn = (column: string) => tokens(column).some((t) => PII_TOKENS.has(t));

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
const isMasked = (v: string) => /[*#•]|x{3,}/i.test(v);

/** What kind of personal data a sample value looks like, or null. */
export function sampleValueKind(raw: string): string | null {
  const v = raw.trim();
  if (!v || isMasked(v)) return null;
  if (/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v)) return "an email address";
  if (/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v)) return "a PAN number";
  const digits = v.replace(/[\s-]/g, "");
  if (/^\d+$/.test(digits)) {
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return "a card number";
    if (/^[2-9]\d{11}$/.test(digits)) return "an Aadhaar-style ID";
  }
  if (/^\+?\d[\d\s-]{8,}\d$/.test(v)) {
    const n = v.replace(/\D/g, "");
    if (n.length >= 10 && n.length <= 13) return "a phone number";
  }
  return null;
}

export function scanPii(dictionary?: string, samples?: string): PiiFinding[] {
  const findings: PiiFinding[] = [];

  const dict = parseTableRows(dictionary, DICT_COLS) ?? [];
  const flagged = new Map<string, boolean>();
  for (const row of dict) {
    const col = row["Column"].trim();
    if (!col) continue;
    const yes = isYes(row["PII Flag"]);
    flagged.set(col.toLowerCase(), yes);
    if (!yes && looksLikePiiColumn(col)) {
      findings.push({ severity: "high", where: `Data Dictionary → ${col}`, message: `"${col}" looks like personal data but its PII Flag isn't Yes.` });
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
      findings.push({ severity: "high", where, message: `A sample value in "${col}" looks like ${exposed} and isn't masked.` });
    } else if (looksLikePiiColumn(col) && values.some((v) => !isMasked(v))) {
      findings.push({ severity: "medium", where, message: `"${col}" looks like personal data — confirm its sample values are masked or synthetic.` });
    }
    if (flagged.get(col.toLowerCase()) === false && exposed) {
      findings.push({ severity: "high", where, message: `"${col}" is marked not-PII in the dictionary, yet its sample values look like personal data.` });
    }
  }

  // high before medium, otherwise in the order found
  return findings.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1));
}
