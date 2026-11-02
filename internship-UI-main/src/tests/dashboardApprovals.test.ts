import { describe, it, expect } from "vitest";
import { dashboardApprovalStatuses, type DocumentContext } from "../hooks/useDocumentContext";

const ctx = (over: Partial<DocumentContext> = {}): DocumentContext => ({
  sources: [], impact: { total: 0, approved: 0 }, business: { total: 0, approved: 0 },
  parent: { rr_display_id: null, business_use_case: null }, use_case: null, arb: null, ...over,
});
const src = (status: string) => ({ path: "db.t", owner: null, status, justification: null, requested: true });

describe("dashboardApprovalStatuses", () => {
  it("is pending everywhere when nothing has happened", () => {
    expect(Object.values(dashboardApprovalStatuses(ctx(), []))).toEqual(["pending", "pending", "pending", "pending", "pending"]);
    expect(dashboardApprovalStatuses(undefined, [])["Infosec Approval"]).toBe("pending");
  });
  it("marks Infosec approved once the Infosec mail is attached", () => {
    expect(dashboardApprovalStatuses(ctx(), ["infosec-approval"])["Infosec Approval"]).toBe("approved");
    expect(dashboardApprovalStatuses(ctx(), ["dfd-diagram"])["Infosec Approval"]).toBe("pending");
  });
  it("derives Source Approval from the owners' decisions", () => {
    const s = (...st: string[]) => dashboardApprovalStatuses(ctx({ sources: st.map(src) }), [])["Source Approval"];
    expect(s("Approved", "Approved")).toBe("approved");
    expect(s("Approved", "Pending")).toBe("reviewing");
    expect(s("Pending")).toBe("pending");
    expect(s("Approved", "Denied")).toBe("revise");
  });
  it("derives Impact and Business from their approved counts", () => {
    const r = dashboardApprovalStatuses(ctx({ impact: { total: 2, approved: 2 }, business: { total: 2, approved: 1 } }), []);
    expect(r["Impact Approval"]).toBe("approved");
    expect(r["Business and Retention Approval"]).toBe("reviewing");
  });
  it("keeps Ranger pending because nothing tracks it", () => {
    expect(dashboardApprovalStatuses(ctx(), ["infosec-approval"])["Ranger Policy Approval"]).toBe("pending");
  });
});
