import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// Post-deployment follow-up (server/routes/deployments.ts): TOPs marks an approved RR deployed,
// then five stages run in order, each owned by one role.

export type DeploymentStageId =
  "pipeline_verification" | "entity_linking" | "catalog_data_dictionary" | "validation" | "close";

export interface DeploymentStage {
  stage_id: DeploymentStageId;
  status: "pending" | "in_progress" | "done";
  seq: number;
  updated_at: string | null;
  updated_by_name: string | null;
  can_act: boolean;   // in progress AND the signed-in role owns it
}

export interface DeploymentRR {
  id: string;
  display_id: string | null;
  title: string;
  rr_type: string;
  state: "completed" | "in_deployment_followup" | "closed";
  went_live_at: string | null;
  can_mark_deployed: boolean;
  stages: DeploymentStage[];
}

export const STAGE_LABELS: Record<DeploymentStageId, { label: string; owner: string }> = {
  pipeline_verification:   { label: "Pipeline route verification", owner: "RR Team" },
  entity_linking:          { label: "Entity linking (data entry 1)", owner: "Data Engineer" },
  catalog_data_dictionary: { label: "Data dictionary (data entry 2)", owner: "PDM" },
  validation:              { label: "Validation", owner: "RR Team" },
  close:                   { label: "Close", owner: "RR Team" },
};

export function useDeployments() {
  return useQuery<DeploymentRR[]>({
    queryKey: ["deployments"],
    queryFn: () => apiFetch<DeploymentRR[]>("/deployments"),
    refetchInterval: 15_000,
  });
}

export function useMarkDeployed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rrId: string) => apiFetch<{ ok: boolean }>(`/deployments/${rrId}/start`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["deployments"] }); qc.invalidateQueries({ queryKey: ["rrs"] }); },
  });
}

export function useCompleteStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rrId, stageId, detail }: { rrId: string; stageId: DeploymentStageId; detail?: string }) =>
      apiFetch<{ ok: boolean }>(`/deployments/${rrId}/stages/${stageId}`, { method: "PATCH", body: JSON.stringify({ detail }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["deployments"] }); qc.invalidateQueries({ queryKey: ["rrs"] }); },
  });
}
