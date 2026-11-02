import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// ── Server response shape ─────────────────────────────────────────────────────

import type { MaskReportEntry } from "../../shared/pii";

export type FieldMaskReport = MaskReportEntry & { field: string };

export interface ServerRR {
  /** PATCH /rrs/:id only: what the server masked in this save (empty when nothing). */
  masking_report?: FieldMaskReport[];
  id: string;
  display_id: string | null;
  title: string;
  type: string;
  /** What the server actually sends for the RR type ("normal" | "minor" | "bug-fix"). */
  rr_type?: string;
  status: string;
  eta: string | null;
  completion: number;
  created_by: string | null;
  created_by_name?: string | null;
  last_edited_by_name?: string | null;
  rr_team_member: string;
  last_edited_date: string | null;
  last_edited_by: string | null;
  created_date: string;
  regularised_by_tops: boolean;
  tops_reasoning: string;
  form_data: Record<string, unknown>;
  area_path?: string | null;
  iteration?: string | null;
  user_story_id?: string | null;
  feature_id?: string | null;
  task_id?: string | null;
  arb_number?: string | null;
  use_case_number?: string | null;
  deployment_type?: string | null;
  deployment_reasoning?: string | null;
  business_vertical?: string | null;
  platform?: string | null;
  use_cases: { id: string; description: string }[];
  members: { developers: string[]; leads: string[]; pdms: string[] };
  stages: Array<{ stage_id: string; status: string; updated_at: number | null; updated_by: string | null; flags?: Record<string, string>; responses?: Record<string, string>; snapshot?: Record<string, string> }>;
  tops_info: { cr_number: string; cr_executor: string; cr_presentation_date: string; planned_deployment: string } | null;
  eta_change_reason?: string | null;
  parent_rr_id?: string | null;
  parent_business_use_case?: string | null;
  parent_rr_display_id?: string | null;
  est_dev_effort_hours?: number | null;
  est_release_effort_hours?: number | null;
  actual_dev_effort_hours?: number | null;
  actual_release_effort_hours?: number | null;
  original_estimate_hours?: number | null;
  remaining_hours?: number | null;
  completed_hours?: number | null;
  related_links?: { id: string; url: string; comment: string | null }[];
  user_story_links?: { id: string; work_item_id: string; comment: string | null }[];
  child_task_links?: { id: string; work_item_id: string; comment: string | null }[];
}

// ── Queries ───────────────────────────────────────────────────────────────────

export function useRRs() {
  return useQuery<ServerRR[]>({
    queryKey: ["rrs"],
    queryFn: () => apiFetch<ServerRR[]>("/rrs"),
  });
}

export function useRR(id: string) {
  return useQuery<ServerRR>({
    queryKey: ["rrs", id],
    queryFn: () => apiFetch<ServerRR>(`/rrs/${id}`),
    enabled: !!id,
  });
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export function useCreateRR() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ServerRR> & { title: string }) =>
      apiFetch<ServerRR>("/rrs", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rrs"] }),
  });
}

// use_cases/related_links/user_story_links/child_task_links are sent in a leaner write shape
// (plain strings, or no `id`) than the richer shape ServerRR sends back — hence the Omit/
// override here, same pattern for all four.
type UpdateRRInput = { id: string } & Omit<
  Partial<ServerRR>, "use_cases" | "related_links" | "user_story_links" | "child_task_links"
> & {
  use_cases?: string[];
  related_links?: { url: string; comment?: string }[];
  user_story_links?: { workItemId: string; comment?: string }[];
  child_task_links?: { workItemId: string; comment?: string }[];
};

/** What is still missing before the RR can be submitted (the server's own submit check). */
export function useRRGate(id: string) {
  return useQuery<{ submitted: boolean; missing: string[] }>({
    queryKey: ["rrs", id, "gate"],
    queryFn: () => apiFetch(`/rrs/${id}/gate`),
    enabled: !!id,
    staleTime: 0,
  });
}

export function useUpdateRR() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: UpdateRRInput) =>
      apiFetch<ServerRR>(`/rrs/${id}`, { method: "PATCH", body: JSON.stringify(withoutServerKeys(data)) }),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ["rrs"] });
      qc.setQueryData(["rrs", updated.id], updated);
    },
  });
}

// The document the pages hold includes keys only the server writes (the masking summary); sending
// them back makes the server reject the whole save.
export function withoutServerKeys<T extends { form_data?: Record<string, unknown> }>(data: T): T {
  if (!data.form_data || !("masking-report" in data.form_data)) return data;
  const { "masking-report": _omit, ...rest } = data.form_data;
  return { ...data, form_data: rest };
}

// §15 release-form gate — POST /rrs/:id/submit. On success the RR gets a display_id and its
// approval stages. On failure (422) the thrown Error carries `.details.missing` (see api.ts).
export function useSubmitRR() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<ServerRR>(`/rrs/${id}/submit`, { method: "POST" }),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ["rrs"] });
      qc.setQueryData(["rrs", updated.id], updated);
    },
  });
}

export function useDeleteRR() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<{ deleted: string }>(`/rrs/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rrs"] }),
  });
}

// The developer's answer to a send-back: moves the stage back to review and carries a reply per flagged field.
export function useResubmit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rrId, responses }: { rrId: string; responses: Record<string, string> }) =>
      apiFetch<ServerRR["stages"]>(`/rrs/${rrId}/resubmit`, { method: "POST", body: JSON.stringify({ responses }) }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["rrs", vars.rrId] });
      qc.invalidateQueries({ queryKey: ["rrs"] });
    },
  });
}

export function useUpdateStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rrId, stageId, status }: { rrId: string; stageId: string; status: string }) =>
      apiFetch<ServerRR["stages"]>(`/rrs/${rrId}/stages/${stageId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: (_data, vars) => qc.invalidateQueries({ queryKey: ["rrs", vars.rrId] }),
  });
}

// ── Adapter: ServerRR → shape expected by RRTable (RRTeamManagerPage / RRTeamPage) ──

export type TableRRStatus = "In Progress" | "Pending" | "Completed" | "Rejected" | "Unassigned";

export interface TableRRItem {
  id: string;
  displayId: string;
  title: string;
  type: string;
  team: string;
  owner: string | null;
  rrTeamMember: string;
  status: TableRRStatus;
  eta: string;
  completion: number;
  crPresentationDate?: string;
  plannedDeployment?: string;
}

// rrs.status is a lowercase lifecycle state ("draft" | "pending" | "in_progress" |
// "completed" | "rejected" | ...) computed server-side (see recomputeCurrentState in
// server/routes/rrs.ts) — distinct from TableRRStatus, which is the badge vocabulary
// RRTable renders. "Unassigned" isn't a lifecycle state at all; it means no RR team
// member has been assigned yet, so it's derived from rr_team_member instead.
export function toDisplayStatus(status: string, rrTeamMember: string): TableRRStatus {
  if (!rrTeamMember) return "Unassigned";
  switch (status) {
    case "in_progress": return "In Progress";
    case "completed":   return "Completed";
    case "rejected":    return "Rejected";
    case "draft":
    case "pending":
    default:            return "Pending";
  }
}

// The server sends rr_type as a slug; the tables show a label.
const RR_TYPE_LABEL: Record<string, string> = { normal: "Normal RR", minor: "Minor RR", "bug-fix": "Bug Fix" };
export function rrTypeLabel(r: { rr_type?: string; type?: string }): string {
  const raw = r.rr_type ?? r.type ?? "";
  return RR_TYPE_LABEL[raw] ?? raw;
}

// Lifecycle status only (no "Unassigned"): what the developer's Task Manager filters on.
export function toLifecycleStatus(status: string): Exclude<TableRRStatus, "Unassigned"> {
  switch (status) {
    case "in_progress": return "In Progress";
    case "completed":   return "Completed";
    case "rejected":    return "Rejected";
    default:            return "Pending";
  }
}

export function toTableItem(r: ServerRR): TableRRItem {
  return {
    id: r.id,
    // display_id (e.g. "RR-2026-001") is only minted once the release-form gate (§15) passes
    // — a still-draft RR falls back to its raw id, same as before this field existed.
    displayId: r.display_id ?? r.id,
    title: r.title,
    type: rrTypeLabel(r),
    team: "RR Team",
    owner: r.created_by_name ?? r.created_by,
    rrTeamMember: r.rr_team_member || "",
    status: toDisplayStatus(r.status, r.rr_team_member),
    eta: r.eta ?? "",
    completion: r.completion,
    crPresentationDate: r.tops_info?.cr_presentation_date || undefined,
    plannedDeployment:  r.tops_info?.planned_deployment   || undefined,
  };
}

// ── Adapter: ServerRR → shape expected by RRDashboardPage ────────────────────

export type DashboardApproval = { approver: string; status: string };

export interface DashboardRRItem {
  id: string;
  displayId: string;
  title: string;
  type: string;
  status: TableRRStatus;
  eta: string;
  completion: number;
  developers: string[];
  leads: string[];
  pdms: string[];
  documentApprovals: DashboardApproval[];
  sourceApprovals: DashboardApproval[];
  lastEdited: { date: string; by: string };
  createdBy: string;
  createdDate: string;
  topsDeploymentInfo?: {
    crNumber: string; crExecutor: string; crPresentationDate: string; plannedDeployment: string;
  };
}

export function toDashboardItem(r: ServerRR): DashboardRRItem {
  const stageMap = Object.fromEntries(r.stages.map((s) => [s.stage_id, s.status]));
  return {
    id: r.id,
    displayId: r.display_id ?? r.id,
    title: r.title,
    type: rrTypeLabel(r),
    status: toDisplayStatus(r.status, r.rr_team_member),
    eta: r.eta ?? "",
    completion: r.completion,
    developers: r.members.developers,
    leads: r.members.leads,
    pdms: r.members.pdms,
    documentApprovals: [
      { approver: "Privacy Team", status: stageMap["privacy"]  ?? "pending" },
      { approver: "RR Team",      status: stageMap["rr-team"]  ?? "pending" },
      { approver: "TOPs Team",    status: stageMap["tops"]     ?? "pending" },
    ],
    sourceApprovals: [
      { approver: "Source Approval",                 status: "pending" },
      { approver: "Business and Retention Approval", status: "pending" },
      { approver: "Infosec Approval",                status: "pending" },
      { approver: "Impact Approval",                 status: "pending" },
      { approver: "Ranger Policy Approval",          status: "pending" },
    ],
    lastEdited: { date: r.last_edited_date ?? r.created_date, by: r.last_edited_by_name ?? r.created_by_name ?? r.last_edited_by ?? r.created_by ?? "" },
    createdBy: r.created_by_name ?? r.created_by ?? "",
    createdDate: r.created_date,
    topsDeploymentInfo: r.tops_info
      ? {
          crNumber:            r.tops_info.cr_number,
          crExecutor:          r.tops_info.cr_executor,
          crPresentationDate:  r.tops_info.cr_presentation_date,
          plannedDeployment:   r.tops_info.planned_deployment,
        }
      : undefined,
  };
}
