import { useState } from "react";
import { RRTable } from "./RRTeamManagerPage";
import { useRRs, toTableItem } from "../../../hooks/useRRs";
import { font, fontSemi } from "../../styles/tokens";

type RRStatus = "In Progress" | "Pending" | "Completed" | "Rejected";
type FilterKey = "All" | RRStatus;

interface RRTeamPageProps {
  onRRClick?: (id: string) => void;
}

export function RRTeamPage({ onRRClick }: RRTeamPageProps) {
  const [filter, setFilter] = useState<FilterKey>("All");
  const { data: serverRRs = [] } = useRRs();
  const allRRs = serverRRs.map(toTableItem);
  const filtered = filter === "All" ? allRRs : allRRs.filter((r) => r.status === filter);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>RR Status</h1>
            <p className={`text-neutral-500 text-sm ${font}`}>Documentation tasks · field completion · cross-team coordination</p>
          </div>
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
