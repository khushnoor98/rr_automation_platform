import { describe, it, expect } from "vitest";
import { toTableItem, toDashboardItem } from "../hooks/useRRs";
import type { ServerRR } from "../hooks/useRRs";

// These are pure adapters — no hooks, no API calls, no mocks needed.
// If they break, the dashboard and table get wrong data silently.

const BASE_RR: ServerRR = {
  id: "RR-2024-001",
  display_id: "RR-2024-001",
  title: "Test Release",
  type: "Standard RR",
  status: "in_progress", // backend lifecycle state (lowercase) — see toDisplayStatus in useRRs.ts
  eta: "20 Jun",
  completion: 50,
  created_by: "Alex Dev",
  rr_team_member: "Sam RR",
  last_edited_date: "18 Jun 2024",
  last_edited_by: "Alex Dev",
  created_date: "1 Jun 2024",
  regularised_by_tops: false,
  tops_reasoning: "",
  form_data: {},
  use_cases: [{ id: "uc-1", description: "Existing use case" }],
  members: { developers: ["dev@co.com"], leads: ["lead@co.com"], pdms: ["pdm@co.com"] },
  stages: [
    { stage_id: "privacy",  status: "approved",  updated_at: 1700000000, updated_by: "Casey Privacy" },
    { stage_id: "rr-team",  status: "reviewing", updated_at: null, updated_by: null },
    { stage_id: "tops",     status: "pending",   updated_at: null, updated_by: null },
  ],
  tops_info: {
    cr_number: "CR-123",
    cr_executor: "Taylor TOPs",
    cr_presentation_date: "25 Jun 2024",
    planned_deployment: "30 Jun 2024",
  },
};

// ── toTableItem ───────────────────────────────────────────────────────────────

describe("toTableItem", () => {
  it("maps core fields correctly", () => {
    const item = toTableItem(BASE_RR);
    expect(item.id).toBe("RR-2024-001");
    expect(item.title).toBe("Test Release");
    expect(item.type).toBe("Standard RR");
    expect(item.status).toBe("In Progress");
    expect(item.completion).toBe(50);
    expect(item.eta).toBe("20 Jun");
    expect(item.rrTeamMember).toBe("Sam RR");
  });

  it("maps tops_info dates through", () => {
    const item = toTableItem(BASE_RR);
    expect(item.crPresentationDate).toBe("25 Jun 2024");
    expect(item.plannedDeployment).toBe("30 Jun 2024");
  });

  it("returns empty string for null eta", () => {
    const item = toTableItem({ ...BASE_RR, eta: null });
    expect(item.eta).toBe("");
  });

  it("returns undefined for crPresentationDate when tops_info is null", () => {
    const item = toTableItem({ ...BASE_RR, tops_info: null });
    expect(item.crPresentationDate).toBeUndefined();
    expect(item.plannedDeployment).toBeUndefined();
  });

  it("returns empty string for empty rr_team_member", () => {
    const item = toTableItem({ ...BASE_RR, rr_team_member: "" });
    expect(item.rrTeamMember).toBe("");
  });
});

// ── toDashboardItem ───────────────────────────────────────────────────────────

describe("toDashboardItem", () => {
  it("maps member arrays correctly", () => {
    const item = toDashboardItem(BASE_RR);
    expect(item.developers).toEqual(["dev@co.com"]);
    expect(item.leads).toEqual(["lead@co.com"]);
    expect(item.pdms).toEqual(["pdm@co.com"]);
  });

  it("builds document approval statuses from stages", () => {
    const item = toDashboardItem(BASE_RR);
    const privacy = item.documentApprovals.find((a) => a.approver === "Privacy Team");
    const rrTeam  = item.documentApprovals.find((a) => a.approver === "RR Team");
    const tops    = item.documentApprovals.find((a) => a.approver === "TOPs Team");
    expect(privacy?.status).toBe("approved");
    expect(rrTeam?.status).toBe("reviewing");
    expect(tops?.status).toBe("pending");
  });

  it("defaults missing stage statuses to pending", () => {
    const item = toDashboardItem({ ...BASE_RR, stages: [] });
    const privacy = item.documentApprovals.find((a) => a.approver === "Privacy Team");
    expect(privacy?.status).toBe("pending");
  });

  it("maps tops_info to topsDeploymentInfo", () => {
    const item = toDashboardItem(BASE_RR);
    expect(item.topsDeploymentInfo?.crNumber).toBe("CR-123");
    expect(item.topsDeploymentInfo?.crExecutor).toBe("Taylor TOPs");
  });

  it("returns undefined topsDeploymentInfo when tops_info is null", () => {
    const item = toDashboardItem({ ...BASE_RR, tops_info: null });
    expect(item.topsDeploymentInfo).toBeUndefined();
  });

  it("uses last_edited_date and last_edited_by for lastEdited", () => {
    const item = toDashboardItem(BASE_RR);
    expect(item.lastEdited.date).toBe("18 Jun 2024");
    expect(item.lastEdited.by).toBe("Alex Dev");
  });

  it("falls back to created_date when last_edited_date is null", () => {
    const item = toDashboardItem({ ...BASE_RR, last_edited_date: null, last_edited_by: null });
    expect(item.lastEdited.date).toBe("1 Jun 2024");
    expect(item.lastEdited.by).toBe("Alex Dev"); // falls back to created_by
  });
});

import { withoutServerKeys } from "../hooks/useRRs";
describe("withoutServerKeys", () => {
  it("drops the server-written masking-report but keeps everything else", () => {
    const out = withoutServerKeys({ title: "t", form_data: { brief: "x", "masking-report": "{}" } });
    expect(out).toEqual({ title: "t", form_data: { brief: "x" } });
  });
  it("returns the same object when there is nothing to drop", () => {
    const d = { form_data: { brief: "x" } };
    expect(withoutServerKeys(d)).toBe(d);
    expect(withoutServerKeys<{ title: string; form_data?: Record<string, unknown> }>({ title: "t" })).toEqual({ title: "t" });
  });
});

describe("Task Manager adapters", () => {
  it("labels the server's rr_type slug instead of reading a missing `type`", async () => {
    const { rrTypeLabel } = await import("../hooks/useRRs");
    expect(rrTypeLabel({ rr_type: "normal" })).toBe("Normal RR");
    expect(rrTypeLabel({ rr_type: "bug-fix" })).toBe("Bug Fix");
    expect(rrTypeLabel({ type: "Standard RR" })).toBe("Standard RR");
  });
  it("lifecycle status ignores RR Team assignment", async () => {
    const { toLifecycleStatus, toDisplayStatus } = await import("../hooks/useRRs");
    expect(toDisplayStatus("in_progress", "")).toBe("Unassigned");
    expect(toLifecycleStatus("in_progress")).toBe("In Progress");
    expect(toLifecycleStatus("draft")).toBe("Pending");
    expect(toLifecycleStatus("completed")).toBe("Completed");
  });
});
