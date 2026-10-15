import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

export type SummaryStatus = "pending_signoff" | "approved" | "rejected" | "stale";

export interface ServerSummary {
  id: string;
  rr_id: string;
  version: number;
  summary_text: string;
  source_content_hash: string;
  generated_by: string;
  generated_at: string;
  status: SummaryStatus;
  signed_off_by: string | null;
  signed_off_at: string | null;
  rejection_reason: string | null;
}

// can_sign_off is a UI hint computed server-side from the caller's identity (never trusted
// as the real gate — POST /signoff re-checks it) so the frontend never needs to know or
// compare against the raw creator user id itself.
export interface SummaryResponse {
  summary: ServerSummary | null;
  can_sign_off: boolean;
}

export function useSummary(rrId: string) {
  return useQuery<SummaryResponse>({
    queryKey: ["summary", rrId],
    queryFn: () => apiFetch<SummaryResponse>(`/rrs/${rrId}/summary`),
    enabled: !!rrId,
  });
}

export function useGenerateSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rrId: string) =>
      apiFetch<SummaryResponse>(`/rrs/${rrId}/summary/generate`, { method: "POST" }),
    onSuccess: (_data, rrId) => qc.invalidateQueries({ queryKey: ["summary", rrId] }),
  });
}

export function useSignOffSummary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rrId, decision, rejectionReason }: {
      rrId: string; decision: "approved" | "rejected"; rejectionReason?: string;
    }) =>
      apiFetch<SummaryResponse>(`/rrs/${rrId}/summary/signoff`, {
        method: "POST",
        body: JSON.stringify({ decision, rejection_reason: rejectionReason }),
      }),
    onSuccess: (_data, vars) => qc.invalidateQueries({ queryKey: ["summary", vars.rrId] }),
  });
}
