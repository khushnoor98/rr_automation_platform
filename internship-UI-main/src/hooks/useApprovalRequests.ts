import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// ── Outbound approval requests (impact / business / source) ───────────────────

export function useApprovalRequests(type: string, rrId?: string) {
  return useQuery<Record<string, unknown>[]>({
    queryKey: ["approval-requests", type, rrId ?? null],
    queryFn: () => {
      const p = new URLSearchParams({ type });
      if (rrId) p.set("rr_id", rrId);
      return apiFetch<Record<string, unknown>[]>(`/approval-requests?${p}`);
    },
  });
}

export function useCreateApprovalRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<Record<string, unknown>>("/approval-requests", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (_data, vars) =>
      qc.invalidateQueries({ queryKey: ["approval-requests", vars.type] }),
  });
}

export function usePatchApprovalRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; [k: string]: unknown }) =>
      apiFetch<{ ok: boolean }>(`/approval-requests/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["approval-requests"] }),
  });
}

export function useDeleteApprovalRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/approval-requests/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["approval-requests"] }),
  });
}

// ── Inbound: My Approvals ─────────────────────────────────────────────────────

export interface MyApprovalsData {
  databases: Array<{
    path: string;
    description: string;
    requests: Array<{
      id: string;
      requestedBy: string;
      rrId: string;
      rrTitle: string;
      justification: string;
      status: "pending" | "approved" | "denied";
      submittedDate: string;
      resolvedDate: string | null;
      denialReason: string | null;
    }>;
  }>;
  impactNotifications: Array<{
    id: string;
    team: string;
    email: string;
    rrId: string;
    rrTitle: string;
    impactDescription: string;
    notifiedDate: string;
    status: "pending" | "approved" | "rejected";
    rejectionReason: string | null;
  }>;
  arbMeetings: Array<{
    id: string;
    rrId: string;
    rrTitle: string;
    meetingIso: string;
    meetingDisplayDate: string;
    meetingTime: string;
    meetingType: "Virtual" | "In-Person";
    attendees: string[];
    approved: boolean;
    rejected: boolean;
    rejectionReason: string | null;
    agenda: string | null;
  }>;
}

export function useMyApprovals() {
  return useQuery<MyApprovalsData>({
    queryKey: ["my-approvals"],
    queryFn: () => apiFetch<MyApprovalsData>("/my-approvals"),
    refetchInterval: 30_000,
  });
}

export function usePatchSourceRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; status: string; denial_reason?: string }) =>
      apiFetch<{ ok: boolean }>(`/my-approvals/source-requests/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-approvals"] }),
  });
}

export function usePatchImpactNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; status: string; rejection_reason?: string }) =>
      apiFetch<{ ok: boolean }>(`/my-approvals/impact/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-approvals"] }),
  });
}

export function usePatchARBMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; approved?: boolean; rejected?: boolean; rejection_reason?: string }) =>
      apiFetch<{ ok: boolean }>(`/my-approvals/arb/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-approvals"] }),
  });
}
