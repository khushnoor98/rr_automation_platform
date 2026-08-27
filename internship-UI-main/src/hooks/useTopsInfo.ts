import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

export interface TopsInfoServer {
  rr_id: string;
  cr_number: string;
  cr_executor: string;
  cr_presentation_date: string;
  planned_deployment: string;
}

export function useTopsInfo(rrId: string) {
  return useQuery<TopsInfoServer>({
    queryKey: ["tops-info", rrId],
    queryFn: () => apiFetch<TopsInfoServer>(`/rrs/${rrId}/tops-info`),
    enabled: !!rrId,
  });
}

export function useUpdateTopsInfo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rrId, ...data }: { rrId: string } & Partial<Omit<TopsInfoServer, "rr_id">>) =>
      apiFetch<TopsInfoServer>(`/rrs/${rrId}/tops-info`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    onSuccess: (_data, vars) => qc.invalidateQueries({ queryKey: ["tops-info", vars.rrId] }),
  });
}
