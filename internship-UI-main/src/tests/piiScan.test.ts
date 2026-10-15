import { describe, it, expect } from "vitest";
import { scanPii, sampleValueKind, looksLikePiiColumn } from "../lib/piiScan";

const dict = (rows: Record<string, string>[]) => JSON.stringify(rows.map((r) => ({ Column: "", "Data Type": "string", Nullable: "no", Description: "", "PII Flag": "", ...r })));
const samples = (rows: Record<string, string>[]) =>
  JSON.stringify(rows.map((r) => ({ "Table Name": "cust", "Column Name": "", "Sample Value 1": "", "Sample Value 2": "", "Sample Value 3": "", ...r })));

describe("looksLikePiiColumn", () => {
  it("matches whole tokens, snake_case and camelCase", () => {
    for (const c of ["email", "customer_email", "mobileNo", "first_name", "DOB", "account_number", "pan", "aadhaar_no"]) {
      expect(looksLikePiiColumn(c), c).toBe(true);
    }
  });
  it("does not trip on look-alike words", () => {
    for (const c of ["panel_id", "company", "txn_id", "amount", "rename_flag", "status"]) {
      expect(looksLikePiiColumn(c), c).toBe(false);
    }
  });
});

describe("sampleValueKind", () => {
  it("recognises unmasked personal data", () => {
    expect(sampleValueKind("a.person@example.com")).toBe("an email address");
    expect(sampleValueKind("ABCDE1234F")).toBe("a PAN number");
    expect(sampleValueKind("+91 98765 43210")).toBe("a phone number");
    expect(sampleValueKind("4111 1111 1111 1111")).toBe("a card number");
    expect(sampleValueKind("2345 6789 0123")).toBe("an Aadhaar-style ID");
  });
  it("ignores masked values and ordinary data", () => {
    for (const v of ["a***@x.com", "XXXX-XXXX-XXXX-1111", "######", "", "   ", "12345", "pending", "2026-10-15", "1234567890123456"]) {
      expect(sampleValueKind(v), v).toBeNull();
    }
  });
  it("does not call a random 16-digit number a card unless it passes Luhn", () => {
    expect(sampleValueKind("4111111111111112")).toBeNull();
    expect(sampleValueKind("4111111111111111")).toBe("a card number");
  });
});

describe("scanPii", () => {
  it("returns nothing for empty or malformed input", () => {
    expect(scanPii(undefined, undefined)).toEqual([]);
    expect(scanPii("nope", "[]")).toEqual([]);
  });

  it("flags a PII-looking column whose PII Flag isn't Yes", () => {
    const f = scanPii(dict([{ Column: "customer_email", "PII Flag": "No" }, { Column: "txn_id", "PII Flag": "No" }]));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ severity: "high", where: "Data Dictionary → customer_email" });
  });

  it("accepts a flagged column with a description, and asks for one when missing", () => {
    expect(scanPii(dict([{ Column: "email", "PII Flag": "Yes", Description: "contact for alerts" }]))).toEqual([]);
    const f = scanPii(dict([{ Column: "email", "PII Flag": "yes" }]));
    expect(f).toHaveLength(1);
    expect(f[0].severity).toBe("medium");
  });

  it("flags unmasked sample values, not masked ones", () => {
    const bad = scanPii(undefined, samples([{ "Column Name": "email", "Sample Value 1": "a.person@example.com" }]));
    expect(bad[0]).toMatchObject({ severity: "high", where: "cust.email" });
    const ok = scanPii(undefined, samples([{ "Column Name": "email", "Sample Value 1": "a***@example.com" }]));
    expect(ok).toEqual([]);
  });

  it("asks to confirm masking when a PII-looking column has plain-looking values", () => {
    const f = scanPii(undefined, samples([{ "Column Name": "first_name", "Sample Value 1": "Alice" }]));
    expect(f).toHaveLength(1);
    expect(f[0].severity).toBe("medium");
  });

  it("calls out a column marked not-PII whose samples look like personal data", () => {
    const f = scanPii(dict([{ Column: "contact", "PII Flag": "No" }]), samples([{ "Column Name": "contact", "Sample Value 1": "a.person@example.com" }]));
    expect(f.some((x) => /marked not-PII/.test(x.message))).toBe(true);
  });

  it("lists high-severity findings first", () => {
    const f = scanPii(
      dict([{ Column: "email", "PII Flag": "Yes" }]),
      samples([{ "Column Name": "first_name", "Sample Value 1": "Alice" }, { "Column Name": "phone", "Sample Value 1": "+91 98765 43210" }])
    );
    expect(f.map((x) => x.severity)).toEqual([...f.map((x) => x.severity)].sort((a, b) => (a === b ? 0 : a === "high" ? -1 : 1)));
    expect(f[0].severity).toBe("high");
  });
});
