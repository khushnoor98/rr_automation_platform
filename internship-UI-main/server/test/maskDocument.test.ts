import { describe, it, expect } from "vitest";
import { maskDocumentFields } from "../lib/maskDocument.ts";

const sample = (rows: Record<string, string>[]) => JSON.stringify(rows.map((r) => ({ "Table Name": "cust", "Column Name": "", "Sample Value 1": "", "Sample Value 2": "", "Sample Value 3": "", ...r })));
const none = async () => ({});

describe("maskDocumentFields", () => {
  it("masks a raw email before it can be saved and reports it", async () => {
    const r = await maskDocumentFields({ "infosec-sample": sample([{ "Column Name": "email", "Sample Value 1": "a.person@example.com" }]) }, none);
    expect(JSON.parse(r.fields["infosec-sample"])[0]["Sample Value 1"]).toBe("a***@example.com");
    expect(r.report).toMatchObject([{ field: "infosec-sample", column: "email", count: 1, kind: "email" }]);
    expect(r.sawSamples).toBe(true);
  });
  it("re-saving the masked result changes nothing", async () => {
    const first = await maskDocumentFields({ "bug-sample": sample([{ "Column Name": "email", "Sample Value 1": "a@b.com" }]) }, none);
    const second = await maskDocumentFields(first.fields, none);
    expect(second.fields).toEqual(first.fields);
    expect(second.report).toEqual([]);
  });
  it("uses the stored dictionary when the payload has none, and does not load it when it does", async () => {
    const stored = { "infosec-dict": JSON.stringify([{ Column: "nick", "PII Flag": "Yes" }]) };
    const r = await maskDocumentFields({ "infosec-sample": sample([{ "Column Name": "nick", "Sample Value 1": "Bobby" }]) }, async () => stored);
    expect(JSON.parse(r.fields["infosec-sample"])[0]["Sample Value 1"]).toBe("B****");

    let loaded = false;
    await maskDocumentFields({
      "infosec-dict": JSON.stringify([]), "tbl-dict": JSON.stringify([]),
      "infosec-sample": sample([{ "Column Name": "x", "Sample Value 1": "y" }]),
    }, async () => { loaded = true; return {}; });
    expect(loaded).toBe(false);
  });
  it("a dictionary-only save passes through untouched", async () => {
    const f = { "infosec-dict": JSON.stringify([{ Column: "email", "PII Flag": "No" }]), "brief": "hello a@b.com" };
    const r = await maskDocumentFields(f, none);
    expect(r.fields).toBe(f);
    expect(r.sawSamples).toBe(false);
  });
  it("malformed table JSON is stored as-is and reported", async () => {
    const r = await maskDocumentFields({ "minor-sample": "{oops" }, none);
    expect(r.fields["minor-sample"]).toBe("{oops");
    expect(r.report[0]).toMatchObject({ field: "minor-sample", kind: "unparsed" });
  });
});
