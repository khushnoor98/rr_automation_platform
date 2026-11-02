import { describe, it, expect } from "vitest";
import { currentValueFor, flagsToRevisions, snapshotOf } from "../app/components/pages/RevisionTypes";

const rr = {
  eta: "2027-03-10T00:00:00.000Z",
  business_vertical_other: "Telecom",
  platform_other: "",
  use_cases: [{ id: "a", description: "Load churn scores daily." }, { id: "b", description: "  " }],
  form_data: { "intro-benefits": "Saves a day of manual work." },
};

describe("what a flagged field holds now", () => {
  it("reads a use case from the RR's list, by position", () => {
    expect(currentValueFor("useCase-0", rr)).toBe("Load churn scores daily.");
    expect(currentValueFor("useCase-1", rr)).toBe("");
    expect(currentValueFor("useCase-5", rr)).toBe("");
  });
  it("reads the Other text for business vertical and platform", () => {
    expect(currentValueFor("businessVerticalOther", rr)).toBe("Telecom");
    expect(currentValueFor("platformOther", rr)).toBe("");
  });
  it("still reads columns and document fields", () => {
    expect(currentValueFor("eta", rr)).toBe("10-03-2027");
    expect(currentValueFor("intro-benefits", rr)).toBe("Saves a day of manual work.");
  });
});

describe("a fix is detected once the saved value differs from the one flagged", () => {
  const flags = { "useCase-0": "Add the business benefit", eta: "Move it after 1 March" };
  const before = { eta: "2027-02-15", use_cases: [] as { description: string }[] };
  const snapshot = snapshotOf(flags, before);

  it("is unchanged while nothing was saved", () => {
    const items = flagsToRevisions(flags, before, snapshot);
    expect(items.every((i) => i.currentResponse === i.baseline)).toBe(true);
  });
  it("is changed after the use case and the ETA are saved", () => {
    const after = { eta: "2027-03-10", use_cases: [{ description: "Retention can target at-risk customers." }] };
    const items = flagsToRevisions(flags, after, snapshot);
    expect(items.every((i) => i.currentResponse !== i.baseline)).toBe(true);
  });
  it("labels use cases from 1, as on the form", () => {
    expect(flagsToRevisions(flags, before, snapshot).find((i) => i.id === "useCase-0")?.fieldLabel).toBe("Use Case 1");
  });
});
