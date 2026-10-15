import { describe, it, expect } from "vitest";
import { parseTableRows, tableHasData, summarizeTable } from "../app/components/shared/tableData";

const cols = ["Column", "Data Type", "PII Flag"];

describe("parseTableRows", () => {
  it("returns null for missing, empty, or malformed values", () => {
    expect(parseTableRows(undefined, cols)).toBeNull();
    expect(parseTableRows("", cols)).toBeNull();
    expect(parseTableRows("not json", cols)).toBeNull();
    expect(parseTableRows("[]", cols)).toBeNull();
    expect(parseTableRows('{"a":1}', cols)).toBeNull();
  });

  it("shapes rows to the requested columns, filling gaps and dropping extras", () => {
    const rows = parseTableRows(JSON.stringify([{ Column: "email", "PII Flag": "Yes", Junk: "x" }]), cols);
    expect(rows).toEqual([{ Column: "email", "Data Type": "", "PII Flag": "Yes" }]);
  });
});

describe("tableHasData", () => {
  it("is false for an untouched blank row (what an empty table saves)", () => {
    expect(tableHasData(JSON.stringify([{ Column: "", "Data Type": "", "PII Flag": "" }]))).toBe(false);
    expect(tableHasData(JSON.stringify([{ Column: "  " }]))).toBe(false);
  });
  it("is true when any cell has text", () => {
    expect(tableHasData(JSON.stringify([{ Column: "", "PII Flag": "Yes" }]))).toBe(true);
  });
  it("is false for undefined or garbage", () => {
    expect(tableHasData(undefined)).toBe(false);
    expect(tableHasData("nope")).toBe(false);
  });
});

describe("summarizeTable", () => {
  it("lists non-empty cells, one line per row, skipping blank rows", () => {
    const v = JSON.stringify([{ Column: "email", "Data Type": "", "PII Flag": "Yes" }, { Column: "", "Data Type": "", "PII Flag": "" }]);
    expect(summarizeTable(v)).toBe("Column: email, PII Flag: Yes");
  });
  it("passes plain text through unchanged", () => {
    expect(summarizeTable("just prose")).toBe("just prose");
    expect(summarizeTable(undefined)).toBe("");
  });
});
