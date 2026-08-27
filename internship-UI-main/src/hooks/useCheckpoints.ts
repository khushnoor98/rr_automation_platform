import { useQuery } from "@tanstack/react-query";
import type { Checkpoint } from "../lib/agentTypes";

export function useCheckpoints(threadId: string) {
  return useQuery<Checkpoint[]>({
    queryKey: ["agent-checkpoints", threadId],
    queryFn: async () => {
      const token = localStorage.getItem("rr_token");
      const res = await fetch(`/agents/checkpoints/${threadId}`, {
        headers: token ? { "X-RR-Token": token } : {},
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    enabled: !!threadId,
    refetchInterval: 2000,
  });
}
