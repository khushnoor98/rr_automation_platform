import { describe, it, expect } from "vitest";
import { classifyColumns, maskSampleTable, maskValue, valueKind, looksLikePiiColumn } from "../../shared/pii";

const dict = (rows: Record<string, string>[]) => JSON.stringify(rows);
const samples = (rows: Record<string, string>[]) =>
  JSON.stringify(rows.map((r) => ({ "Table Name": "cust", "Column Name": "", "Sample Value 1": "", "Sample Value 2": "", "Sample Value 3": "", ...r })));
const run = (rows: Record<string, string>[], d?: string) => {
  const r = maskSampleTable(samples(rows), classifyColumns(d));
  return { ...r, rows: JSON.parse(r.value) as Record<string, string>[] };
};

describe("maskValue", () => {
  it("masks each format and keeps its shape", () => {
    expect(maskValue("a.person@example.com", "email")).toBe("a***@example.com");
    expect(maskValue("+91 98765 43210", "phone")).toBe("********3210");
    expect(maskValue("4111 1111 1111 1111", "card")).toBe("**** **** **** 1111");
    expect(maskValue("ABCDE1234F", "pan")).toBe("AB*****34F");
    expect(maskValue("2345 6789 0123", "aadhaar")).toBe("********0123");
    expect(maskValue("Alice", null)).toBe("A****");
    expect(maskValue("Bartholomew-Longname", null)).toBe("B*******");
    expect(maskValue("X", null)).toBe("*");
  });
  it("every output is itself recognised as masked (idempotent)", () => {
    const t = run([{ "Column Name": "customer_email", "Sample Value 1": "a.person@example.com", "Sample Value 2": "Alice" }]);
    const again = maskSampleTable(t.value, classifyColumns());
    expect(again.value).toBe(t.value);
    expect(again.report).toEqual([]);
  });
});

describe("column rules", () => {
  it("benign suffix excludes account_type but not account_no", () => {
    expect(looksLikePiiColumn("account_type")).toBe(false);
    expect(looksLikePiiColumn("card_status")).toBe(false);
    expect(looksLikePiiColumn("account_no")).toBe(true);
  });
  it("masks any value in a name-only PII column", () => {
    const r = run([{ "Column Name": "first_name", "Sample Value 1": "Alice" }]);
    expect(r.rows[0]["Sample Value 1"]).toBe("A****");
    expect(r.report).toEqual([{ table: "cust", column: "first_name", count: 1, kind: "generic", reason: "name" }]);
  });
  it("masks a column flagged in the dictionary even when its name is harmless", () => {
    const d = dict([{ Column: "nickname_x", "PII Flag": "Yes", Description: "" }]);
    const r = run([{ "Column Name": "Nickname_X", "Sample Value 1": "Bobby" }], d);
    expect(r.rows[0]["Sample Value 1"]).toBe("B****");
    expect(r.report[0].reason).toBe("flag");
  });
  it("masks a looks-like-PII value in a harmless column (pattern backstop)", () => {
    const r = run([{ "Column Name": "notes", "Sample Value 1": "x@y.com", "Sample Value 2": "hello" }]);
    expect(r.rows[0]["Sample Value 1"]).toBe("x***@y.com");
    expect(r.rows[0]["Sample Value 2"]).toBe("hello");
    expect(r.report[0].reason).toBe("pattern");
  });
  it("leaves non-PII columns, empty cells and masked values untouched", () => {
    const rows = [{ "Column Name": "amount", "Sample Value 1": "42", "Sample Value 2": "", "Sample Value 3": "a***@x.com" }];
    const r = maskSampleTable(samples(rows), classifyColumns());
    expect(r.value).toBe(samples(rows));
    expect(r.report).toEqual([]);
  });
});

describe("override", () => {
  it("PII Flag = No with a Not PII: reason un-flags a name-only match", () => {
    const d = dict([{ Column: "first_name", "PII Flag": "No", Description: "Not PII: product first name, not a person" }]);
    expect(run([{ "Column Name": "first_name", "Sample Value 1": "Widget" }], d).rows[0]["Sample Value 1"]).toBe("Widget");
  });
  it("an ordinary description is not a reason: \"Phone\" still masks", () => {
    const d = dict([{ Column: "mobile_no", "PII Flag": "No", Description: "Phone" }]);
    expect(run([{ "Column Name": "mobile_no", "Sample Value 1": "123456789" }], d).rows[0]["Sample Value 1"]).toBe("1*******");
    expect(classifyColumns(d).overridden.size).toBe(0);
  });
  it("\"Not PII:\" with nothing after it is not a reason", () => {
    const d = dict([{ Column: "first_name", "PII Flag": "No", Description: "Not PII:" }]);
    expect(classifyColumns(d).overridden.size).toBe(0);
  });
  it("needs a reason: No with an empty description still masks", () => {
    const d = dict([{ Column: "first_name", "PII Flag": "No", Description: "" }]);
    expect(run([{ "Column Name": "first_name", "Sample Value 1": "Widget" }], d).rows[0]["Sample Value 1"]).toBe("W*****");
  });
  it("does not override the value-pattern backstop", () => {
    const d = dict([{ Column: "mail_ref", "PII Flag": "No", Description: "Not PII: internal ref" }]);
    expect(run([{ "Column Name": "mail_ref", "Sample Value 1": "a@b.com" }], d).rows[0]["Sample Value 1"]).toBe("a***@b.com");
  });
  it("an explicit Yes wins over a No in another dictionary", () => {
    const c = classifyColumns(dict([{ Column: "first_name", "PII Flag": "No", Description: "Not PII: x" }]), dict([{ Column: "first_name", "PII Flag": "Yes" }]));
    expect(c.pii.get("first_name")).toBe("flag");
    expect(c.overridden.has("first_name")).toBe(false);
  });
});

describe("robustness", () => {
  it("malformed JSON is returned as-is and reported", () => {
    const r = maskSampleTable("{not json", classifyColumns());
    expect(r.value).toBe("{not json");
    expect(r.report[0].kind).toBe("unparsed");
  });
  it("empty / [] tables produce no report", () => {
    expect(maskSampleTable("", classifyColumns())).toEqual({ value: "", report: [] });
    expect(maskSampleTable("[]", classifyColumns()).report).toEqual([]);
  });
  it("aggregates counts per table/column/kind", () => {
    const r = run([{ "Column Name": "email", "Sample Value 1": "a@b.com", "Sample Value 2": "c@d.com", "Sample Value 3": "e@f.com" }]);
    expect(r.report).toEqual([{ table: "cust", column: "email", count: 3, kind: "email", reason: "name" }]);
  });
  it("valueKind keeps its existing detections", () => {
    expect(valueKind("1234567890123456")).toBeNull();
    expect(valueKind("2026-10-15")).toBeNull();
  });
});
