import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// Facts derived from what the portal holds for an RR (server/routes/documentContext.ts) — shown in
// the RR Document where it used to print static "auto-filled from CMDB" captions.

export interface SourceFact {
  path: string;
  owner: string | null;
  status: string;            // Approved | Pending | Denied | Rejected …
  justification: string | null;
  requested: boolean;
}

export interface DocumentContext {
  sources: SourceFact[];
  impact: { total: number; approved: number };
  business: { total: number; approved: number };
  parent: { rr_display_id: string | null; business_use_case: string | null };
  use_case: { use_case_number: string; title: string } | null;
  arb: { arb_number: string; name: string; status: string | null; schedule_date: string | null; attendees: string[]; host: string | null; dev_lead: string | null } | null;
}

export function useDocumentContext(rrId?: string) {
  return useQuery<DocumentContext>({
    queryKey: ["document-context", rrId],
    queryFn: () => apiFetch<DocumentContext>(`/rrs/${rrId}/document-context`),
    enabled: !!rrId,
  });
}

export type DashboardApprovalStatus = "approved" | "pending" | "reviewing" | "revise";

// A count of approvals (impact / business) as one status: none yet or none approved = pending,
// some = reviewing, all = approved.
function fromCounts(c: { total: number; approved: number } | undefined): DashboardApprovalStatus {
  if (!c || c.total === 0 || c.approved === 0) return "pending";
  return c.approved >= c.total ? "approved" : "reviewing";
}

/**
 * What the RR Dashboard's "Source Approvals" panel shows, from what the portal really holds:
 * the Infosec mail on the document, the source tables and their owners' decisions, and the
 * impact / business approvals. Ranger policy approval is not tracked anywhere yet, so it stays pending.
 */
export function dashboardApprovalStatuses(ctx: DocumentContext | undefined, attached: string[]): Record<string, DashboardApprovalStatus> {
  const sources = ctx?.sources ?? [];
  let source: DashboardApprovalStatus = "pending";
  if (sources.some((s) => /^(denied|rejected)$/i.test(s.status))) source = "revise";
  else if (sources.length > 0 && sources.every((s) => /^approved$/i.test(s.status))) source = "approved";
  else if (sources.some((s) => /^approved$/i.test(s.status))) source = "reviewing";

  return {
    "Infosec Approval": attached.includes("infosec-approval") ? "approved" : "pending",
    "Source Approval": source,
    "Impact Approval": fromCounts(ctx?.impact),
    "Business and Retention Approval": fromCounts(ctx?.business),
    "Ranger Policy Approval": "pending",
  };
}

// The short text the validation list evaluates for each derived field (empty = nothing to show yet).
export function derivedSummaries(ctx: DocumentContext | undefined, attached: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (ctx) {
    const owners = [...new Set(ctx.sources.map((s) => s.owner).filter((o): o is string => !!o))];
    if (owners.length) out["tbl-owner"] = owners.join(", ");
    if (ctx.arb) out["arb-registry"] = `${ctx.arb.arb_number} ${ctx.arb.status ?? "Pending"}`;
    if (ctx.sources.length) {
      const ok = ctx.sources.filter((s) => /^approved$/i.test(s.status)).length;
      out["tbl-src-approval"] = `${ok} of ${ctx.sources.length} approved`;
    }
  }
  if (attached.includes("infosec-approval")) out["exec-infosec"] = "attached";
  return out;
}
