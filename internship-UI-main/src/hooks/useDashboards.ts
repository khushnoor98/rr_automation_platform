import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

export interface DashboardLink {
  key: string;
  name: string;
  description: string;
  /** null when the server has no workspace host configured */
  url: string | null;
  /** the published dashboard in embeddable form; the workspace must list the portal's domain as approved */
  embedUrl: string | null;
}

export function useDashboards() {
  return useQuery<DashboardLink[]>({
    queryKey: ["analytics-dashboards"],
    queryFn: () => apiFetch<DashboardLink[]>("/analytics/dashboards"),
    staleTime: 5 * 60_000,
  });
}

/** One generated RR from the analytics Gold layer, with where each review stage stands. */
export interface DemoRR {
  display_id: string;
  title: string;
  rr_type: string;
  rr_state: string;
  owner_name: string | null;
  submitted_at: string | null;
  went_live_at: string | null;
  rr_team_status: string | null;
  privacy_status: string | null;
  tops_status: string | null;
}

export function useDemoRRs() {
  return useQuery<DemoRR[]>({
    queryKey: ["analytics-demo-rrs"],
    queryFn: () => apiFetch<DemoRR[]>("/analytics/demo-rrs"),
    staleTime: 60_000,
    retry: false,
  });
}
