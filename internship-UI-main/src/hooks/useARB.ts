import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

export interface ARBData {
  arbName?: string;
  oldArbNumber?: string;
  host?: string;
  devLead?: string;
  description?: string;
  platform?: string;
  business?: string;
  domain?: string;
  scheduleDate?: string;
  status?: string;
  attendees?: string[];
  suggestions?: string;
  queueData?: Record<string, string>;
}

export function useARB() {
  return useQuery<ARBData>({
    queryKey: ["arb"],
    queryFn: () => apiFetch<ARBData>("/arb"),
  });
}

export function useSaveARB() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: ARBData) => apiFetch<ARBData>("/arb", { method: "PUT", body: JSON.stringify(data) }),
    onSuccess: (data) => qc.setQueryData(["arb"], data),
  });
}
