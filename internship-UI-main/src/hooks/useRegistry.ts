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

export type UseCaseInput = Partial<Omit<UseCase, "id" | "use_case_number" | "created_by" | "created_by_name" | "created_at">> & {
  title: string;
  number?: string;   // a UC- number reserved earlier
};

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
  number?: string;   // an ARB- number reserved earlier
  use_case_number: string;
  name: string;
  status?: string;
  schedule_date?: string;
  data?: Record<string, unknown>;
}

// ── Number ledger: reserve a number ahead of time, release it if it isn't needed ─────────────

export interface ReservedNumber {
  id: string;
  kind: "UC" | "ARB";
  number: string;
  status: "reserved" | "used" | "voided";
  allocated_at: string;
}

export function useReservedNumbers(kind: "UC" | "ARB") {
  return useQuery<ReservedNumber[]>({
    queryKey: ["registry", "numbers", kind],
    queryFn: () => apiFetch<ReservedNumber[]>(`/registry/numbers/mine?kind=${kind}`),
  });
}

export function useReserveNumber(kind: "UC" | "ARB") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<ReservedNumber>("/registry/numbers/reserve", { method: "POST", body: JSON.stringify({ kind }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registry", "numbers", kind] }),
  });
}

export function useVoidNumber(kind: "UC" | "ARB") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (number: string) =>
      apiFetch<{ ok: boolean }>(`/registry/numbers/${number}/void`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["registry", "numbers", kind] }),
  });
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["registry", "use-cases"] });
      qc.invalidateQueries({ queryKey: ["registry", "numbers"] });
    },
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["registry", "arbs"] });
      qc.invalidateQueries({ queryKey: ["registry", "numbers"] });
    },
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
