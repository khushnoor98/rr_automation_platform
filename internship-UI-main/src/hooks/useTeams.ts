import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

export interface ServerTeam {
  id: string;
  name: string;
  owner_id: string;
  members: { developers: string[]; leads: string[]; pdms: string[] };
}

export function toSavedTeam(t: ServerTeam) {
  return { id: t.id, name: t.name, developers: t.members.developers, leads: t.members.leads, pdms: t.members.pdms };
}

function teamsKey(): string {
  try {
    const token = localStorage.getItem("rr_token");
    if (!token) return "rr-teams-anon";
    const userId = JSON.parse(atob(token.split(".")[1])).userId ?? "anon";
    return `rr-teams-${userId}`;
  } catch { return "rr-teams-anon"; }
}

function readTeamsCache(): ServerTeam[] | undefined {
  try { return JSON.parse(localStorage.getItem(teamsKey()) ?? "null") ?? undefined; } catch { return undefined; }
}

function writeTeamsCache(teams: ServerTeam[]) {
  try { localStorage.setItem(teamsKey(), JSON.stringify(teams)); } catch {}
}

export function useTeams() {
  return useQuery<ServerTeam[]>({
    queryKey: ["teams"],
    queryFn: async () => {
      const teams = await apiFetch<ServerTeam[]>("/teams");
      writeTeamsCache(teams);
      return teams;
    },
    // Show cached localStorage data immediately while API fetches; stale but visible
    initialData: readTeamsCache,
    initialDataUpdatedAt: 0, // always stale so a fresh fetch runs
  });
}

export function useCreateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name: string; members: { developers: string[]; leads: string[]; pdms: string[] } }) =>
      apiFetch<ServerTeam>("/teams", { method: "POST", body: JSON.stringify(data) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["teams"] }),
  });
}

export function useDeleteTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/teams/${id}`, { method: "DELETE" }),
    onSuccess: (_, id) => {
      // Remove from localStorage cache immediately so it doesn't flash back
      const cached = readTeamsCache();
      if (cached) writeTeamsCache(cached.filter((t) => t.id !== id));
      qc.invalidateQueries({ queryKey: ["teams"] });
    },
  });
}
