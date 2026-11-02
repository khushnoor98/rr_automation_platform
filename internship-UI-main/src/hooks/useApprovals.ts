import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";
import type { ApprovalStage, ApprovalStatus, ChatMessage } from "../app/components/pages/RRApprovalTypes";

// ── Chat messages ─────────────────────────────────────────────────────────────

interface ServerMessage {
  id: number;
  rr_id: string;
  stage_id: string;
  from_role: "team" | "you";
  text: string;
  created_at: string;
}

function toChat(m: ServerMessage): ChatMessage {
  return {
    id: m.id,
    from: m.from_role,
    stageId: m.stage_id,
    text: m.text,
    timestamp: m.created_at,
  };
}

export function useChatMessages(rrId: string) {
  return useQuery<ChatMessage[]>({
    queryKey: ["messages", rrId],
    queryFn: async () => {
      const data = await apiFetch<ServerMessage[]>(`/rrs/${rrId}/messages`);
      return data.map(toChat);
    },
    enabled: !!rrId,
    refetchInterval: 5000,
  });
}

export function useSendMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      rrId, stageId, fromRole, text,
    }: { rrId: string; stageId: string; fromRole: "team" | "you"; text: string }) =>
      apiFetch<ServerMessage>(`/rrs/${rrId}/messages`, {
        method: "POST",
        body: JSON.stringify({ stage_id: stageId, from_role: fromRole, text }),
      }),
    onSuccess: (_data, vars) => qc.invalidateQueries({ queryKey: ["messages", vars.rrId] }),
  });
}

// ── Stage updates ─────────────────────────────────────────────────────────────

interface ServerStage {
  stage_id: string;
  status: string;
  updated_at: number | null;
  updated_by: string | null;
}

function stageStatusToApproval(s: string): ApprovalStatus {
  if (s === "reviewing") return "reviewing";
  if (s === "approved")  return "approved";
  if (s === "revise")    return "revise";
  return "pending";
}

export function useApprovalStages(rrId: string) {
  return useQuery<ServerStage[]>({
    queryKey: ["stages", rrId],
    queryFn: () => apiFetch<ServerStage[]>(`/rrs/${rrId}/stages`),
    enabled: !!rrId,
    refetchInterval: 5000,
  });
}

export function usePatchStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rrId, stageId, status, flags, snapshot }: { rrId: string; stageId: string; status: string; flags?: Record<string, string>; snapshot?: Record<string, string> }) =>
      apiFetch<ServerStage>(`/rrs/${rrId}/stages/${stageId}`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(flags !== undefined && { flags }), ...(snapshot !== undefined && { snapshot }) }),
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["stages", vars.rrId] });
      qc.invalidateQueries({ queryKey: ["rrs", vars.rrId] });
    },
  });
}

export { stageStatusToApproval };
