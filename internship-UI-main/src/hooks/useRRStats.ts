import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

// Dashboard numbers from GET /rrs/stats (server/routes/rrs.ts). Scoped on the server to the RRs
// the signed-in user can see, so the cards always agree with the RR list.

export interface RRActivity {
  display_id: string | null;
  stage_id: string;
  to_status: string;
  detail: string | null;
  actor: string | null;
  created_at: string;
}

export interface RRStats {
  total: number;
  by_state: { draft: number; pending: number; in_progress: number; completed: number; rejected: number };
  open_by_stage: Record<string, number>;   // stage_id -> RRs currently waiting on that team
  avg_cycle_days: number | null;           // completed RRs only
  completed_count: number;
  rework_rate: number | null;              // % of submitted RRs sent back for revision at least once
  recent_activity: RRActivity[];
}

export function useRRStats() {
  return useQuery<RRStats>({
    queryKey: ["rr-stats"],
    queryFn: () => apiFetch<RRStats>("/rrs/stats"),
    refetchInterval: 30_000,
  });
}
