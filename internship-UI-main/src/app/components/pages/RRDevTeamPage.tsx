import { useState } from "react";
import { Add } from "@carbon/icons-react";
import { RRTable } from "./RRTeamManagerPage";
import { useRRs, toTableItem, toLifecycleStatus } from "../../../hooks/useRRs";
import { font, fontSemi } from "../../styles/tokens";
import type { UserRole } from "../sidebar/types";

type RRStatus = "In Progress" | "Pending" | "Completed" | "Rejected";
type FilterKey = "All" | RRStatus;

export function RRDevTeamPage({
  role,
  onRRClick,
  onNewRR,
}: {
  role?: UserRole;
  onRRClick?: (id: string) => void;
  onNewRR?: () => void;
}) {
  const canCreateRR = role === "developer" || role === "pdm";
  const [filter, setFilter] = useState<FilterKey>("All");
  const { data: serverRRs = [] } = useRRs();
  // The developer's Task Manager shows the lifecycle (In Progress, Pending ...). Whether an RR Team
  // member has been assigned is the RR Manager's concern, so "Unassigned" must not hide an RR from its tab.
  const allRRs = serverRRs.map((r) => ({ ...toTableItem(r), status: toLifecycleStatus(r.status) }));
  const filtered = filter === "All" ? allRRs : allRRs.filter((r) => r.status === filter);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>Task Manager</h1>
            <p className={`text-neutral-500 text-sm ${font}`}>Pipeline changes · deployment execution · test results</p>
          </div>
          {canCreateRR && (
            <button
              onClick={onNewRR}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white ${font} bg-blue-600`}
            >
              <Add size={14} />
              New RR
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 mb-4 bg-neutral-900 border border-neutral-800 rounded-lg p-1 w-fit">
          {(["All", "In Progress", "Pending", "Completed", "Rejected"] as FilterKey[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-md text-[12px] transition-colors ${font} ${
                filter === f ? "bg-neutral-700 text-neutral-50" : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <RRTable rows={filtered} showTeamCol={false} filterKey={filter} onRRClick={onRRClick} />
      </div>
    </div>
  );
}
