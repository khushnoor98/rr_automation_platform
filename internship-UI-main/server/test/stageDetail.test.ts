import { describe, it, expect } from "vitest";
import { parseStageDetail } from "../lib/stageDetail.ts";

describe("parseStageDetail", () => {
  it("returns empty flags, responses and snapshot for no detail or garbage", () => {
    expect(parseStageDetail(null)).toEqual({ flags: {}, responses: {}, snapshot: {} });
    expect(parseStageDetail("not json")).toEqual({ flags: {}, responses: {}, snapshot: {} });
    expect(parseStageDetail("null")).toEqual({ flags: {}, responses: {}, snapshot: {} });
  });
  it("reads a send-back as flags with no responses", () => {
    expect(parseStageDetail(JSON.stringify({ eta: "move to the 5th" }))).toEqual({ flags: { eta: "move to the 5th" }, responses: {}, snapshot: {} });
  });
  it("reads a resubmit as the original flags plus the developer's responses", () => {
    const detail = JSON.stringify({ __resubmit: { flags: { eta: "move to the 5th" }, responses: { eta: "moved to 5 Nov" } } });
    expect(parseStageDetail(detail)).toEqual({ flags: { eta: "move to the 5th" }, responses: { eta: "moved to 5 Nov" }, snapshot: {} });
  });
  it("keeps what each flagged field held out of the flags", () => {
    const detail = JSON.stringify({ eta: "move to the 5th", __snapshot: { eta: "2026-11-01" } });
    expect(parseStageDetail(detail)).toEqual({ flags: { eta: "move to the 5th" }, responses: {}, snapshot: { eta: "2026-11-01" } });
  });
  it("carries the snapshot through a resubmit", () => {
    const detail = JSON.stringify({ __resubmit: { flags: { eta: "x" }, responses: {}, snapshot: { eta: "2026-11-01" } } });
    expect(parseStageDetail(detail).snapshot).toEqual({ eta: "2026-11-01" });
  });
  it("never treats the resubmit wrapper itself as a flagged field", () => {
    const { flags } = parseStageDetail(JSON.stringify({ __resubmit: { flags: {}, responses: {} } }));
    expect(Object.keys(flags)).not.toContain("__resubmit");
  });
});
