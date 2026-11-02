import { describe, it, expect } from "vitest";
import { currentValueFor, flagsToRevisions, previousRound } from "../app/components/pages/RevisionTypes";

const rr = {
  eta: "2026-11-05T00:00:00.000Z",
  area_path: "Data\Recharge",
  form_data: { "tbl-retention": "30 days", "intro-job-name": "daily_load" },
};

describe("currentValueFor", () => {
  it("reads RR Form fields from the RR record, not from form_data", () => {
    expect(currentValueFor("areaPath", rr)).toBe("Data\Recharge");
  });
  it("shows dates day-month-year, as the form does", () => {
    expect(currentValueFor("eta", rr)).toBe("05-11-2026");
  });
  it("reads RR Document fields from form_data", () => {
    expect(currentValueFor("intro-job-name", rr)).toBe("daily_load");
  });
  it("is empty for an unknown key or a missing RR", () => {
    expect(currentValueFor("nope", rr)).toBe("");
    expect(currentValueFor("eta", undefined)).toBe("");
  });
});

describe("revisions and the previous round", () => {
  it("gives the developer the field's present value (it used to be blank for form fields)", () => {
    const [item] = flagsToRevisions({ eta: "move to the 5th" }, rr);
    expect(item.fieldLabel).toBe("Eta");
    expect(item.feedback).toBe("move to the 5th");
    expect(item.currentResponse).toBe("05-11-2026");
  });
  it("puts the comment, the reply and the present value side by side for the reviewer", () => {
    const [item] = previousRound({ eta: "move to the 5th" }, { eta: "moved to 5 Nov" }, rr);
    expect(item).toMatchObject({ key: "eta", comment: "move to the 5th", response: "moved to 5 Nov", currentValue: "05-11-2026" });
  });
  it("marks a flag the developer did not answer as having no reply", () => {
    const [item] = previousRound({ eta: "move to the 5th" }, {}, rr);
    expect(item.response).toBe("");
  });
  it("ignores empty flags", () => {
    expect(previousRound({ eta: "" }, {}, rr)).toEqual([]);
  });
});
