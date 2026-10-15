import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// Use Case / ARB registry (server/routes/registry.ts). Numbers are minted by the database;
// the client never sends one — it only picks from what these lists return.

export interface UseCase {
  id: string;
  use_case_number: string;
  title: string;
  description: string | null;
  acceptance_criteria: string | null;
  link: string | null;
  business_vertical: string | null;
  platform: string | null;
  priority: string | null;
  pdm_owner: string | null;
  business_team: string | null;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

export type UseCaseInput = Partial<Omit<UseCase, "id" | "use_case_number" | "created_by" | "created_by_name" | "created_at">> & { title: string };

export interface ARB {
  id: string;
  arb_number: string;
  use_case_number: string;
  name: string;
  status: string | null;
  schedule_date: string | null;
  data: Record<string, unknown>;
  created_by: string;
  created_by_name: string;
  created_at: string;
}

export interface ARBInput {
  use_case_number: string;
  name: string;
  status?: string;
  schedule_date?: string;
  data?: Record<string, unknown>;
}

export function useUseCases() {
  return useQuery<UseCase[]>({
    queryKey: ["registry", "use-cases"],
    queryFn: () => apiFetch<UseCase[]>("/registry/use-cases"),
  });
}

export function useCreateUseCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UseCaseInput) =>
      apiFetch<UseCase>("/registry/use-cases", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registry", "use-cases"] }),
  });
}

export function useARBs() {
  return useQuery<ARB[]>({
    queryKey: ["registry", "arbs"],
    queryFn: () => apiFetch<ARB[]>("/registry/arbs"),
  });
}

export function useCreateARB() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ARBInput) =>
      apiFetch<ARB>("/registry/arbs", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registry", "arbs"] }),
  });
}

export function useUpdateARB() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & Partial<Omit<ARBInput, "use_case_number">>) =>
      apiFetch<ARB>(`/registry/arbs/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registry", "arbs"] }),
  });
}
