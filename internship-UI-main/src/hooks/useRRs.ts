import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// ── Server response shape ─────────────────────────────────────────────────────

export interface ServerRR {
  id: string;
  title: string;
  type: string;
  status: string;
  eta: string | null;
  completion: number;
  created_by: string | null;
  rr_team_member: string;
  last_edited_date: string | null;
  last_edited_by: string | null;
  created_date: string;
  regularised_by_tops: boolean;
  tops_reasoning: string;
  form_data: Record<string, unknown>;
  members: { developers: string[]; leads: string[]; pdms: string[] };
  stages: Array<{ stage_id: string; status: string; updated_at: number | null; updated_by: string | null; flags?: Record<string, string> }>;
  tops_info: { cr_number: string; cr_executor: string; cr_presentation_date: string; planned_deployment: string } | null;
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

export function useUpdateRR() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Partial<ServerRR>) =>
      apiFetch<ServerRR>(`/rrs/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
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

export function toTableItem(r: ServerRR): TableRRItem {
  return {
    id: r.id,
    title: r.title,
    type: r.type,
    team: "RR Team",
    owner: r.created_by,
    rrTeamMember: r.rr_team_member || "",
    status: (r.status as TableRRStatus) || "Pending",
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
  title: string;
  type: string;
  status: string;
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
    title: r.title,
    type: r.type,
    status: r.status,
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
    lastEdited: { date: r.last_edited_date ?? r.created_date, by: r.last_edited_by ?? r.created_by ?? "" },
    createdBy: r.created_by ?? "",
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
