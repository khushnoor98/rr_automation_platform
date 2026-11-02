import { useState, useRef, useEffect } from "react";
import { CheckmarkFilled, InProgress, Pending, Warning, OverflowMenuHorizontal, UserFollow, Close } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { useRRs, useUpdateRR, toTableItem } from "../../../hooks/useRRs";

type RRStatus = "In Progress" | "Pending" | "Completed" | "Rejected" | "Unassigned";
type FilterKey = "All" | RRStatus;

const statusConfig: Record<RRStatus, { label: string; cls: string; icon: React.ReactNode }> = {
  "In Progress": { label: "In Progress", cls: "bg-orange-900/30 text-orange-400", icon: <InProgress size={11} /> },
  "Pending":     { label: "Pending",     cls: "bg-yellow-900/30 text-yellow-400", icon: <Pending size={11} /> },
  "Completed":   { label: "Completed",   cls: "bg-green-900/30 text-green-400",   icon: <CheckmarkFilled size={11} /> },
  "Rejected":    { label: "Rejected",    cls: "bg-red-900/30 text-red-400",       icon: <Warning size={11} /> },
  "Unassigned":  { label: "Unassigned",  cls: "bg-neutral-800 text-neutral-500",  icon: <Pending size={11} /> },
};

interface RRItem {
  id: string;
  displayId: string;
  title: string;
  type: string;
  team: string;
  owner: string | null;
  rrTeamMember: string;
  status: RRStatus;
  eta: string;
  completion: number;
  crPresentationDate?: string;
  plannedDeployment?: string;
}


interface Member {
  id: string;
  name: string;
  initials: string;
  activeTasks: number;
  maxTasks: number;
}

const MEMBERS: Member[] = [
  { id: "sarah",  name: "Sarah Chen",  initials: "SC", activeTasks: 2, maxTasks: 8 },
  { id: "marcus", name: "Marcus J.",   initials: "MJ", activeTasks: 4, maxTasks: 8 },
  { id: "priya",  name: "Priya K.",    initials: "PK", activeTasks: 5, maxTasks: 8 },
  { id: "david",  name: "David L.",    initials: "DL", activeTasks: 7, maxTasks: 8 },
];

// ─── Assignee picker panel ────────────────────────────────────────────────────
function memberLoadColor(m: Member) {
  const pct = m.activeTasks / m.maxTasks;
  if (pct >= 0.75) return "bg-red-500";
  if (pct >= 0.5)  return "bg-yellow-500";
  return "bg-green-500";
}

function memberBarBg(m: Member) {
  const pct = m.activeTasks / m.maxTasks;
  if (pct >= 0.75) return "bg-red-500/20";
  if (pct >= 0.5)  return "bg-yellow-500/20";
  return "bg-green-500/20";
}

function AssigneePanel({
  rrId,
  rrLabel,
  onAssign,
  onClose,
}: {
  rrId: string;
  rrLabel: string;
  onAssign: (rrId: string, member: Member) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const sorted = [...MEMBERS].sort((a, b) => a.activeTasks - b.activeTasks);
  const suggested = sorted[0];

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  function handleSelect(m: Member) {
    setSelected(m.id);
  }

  function handleConfirm() {
    const m = MEMBERS.find((x) => x.id === selected);
    if (m) onAssign(rrId, m);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
      <div ref={ref} className="w-[480px] bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 border-b border-neutral-800">
          <div>
            <h2 className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>Select Assignee</h2>
            <p className={`text-neutral-500 text-xs mt-0.5 ${font}`}>
              Ranked by current active task count
            </p>
            <p className={`text-[10px] text-neutral-600 mt-0.5 ${font}`}>
              Assigning: <span className="text-blue-400">{rrLabel}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-600 hover:text-neutral-300 transition-colors p-1 -mt-0.5"
          >
            <Close size={16} />
          </button>
        </div>

        {/* Member list */}
        <div className="flex flex-col gap-2 p-4">
          {sorted.map((m) => {
            const pct = Math.round((m.activeTasks / m.maxTasks) * 100);
            const isHighLoad = m.activeTasks / m.maxTasks >= 0.75;
            const isSuggested = m.id === suggested.id;
            const isSelected = selected === m.id;
            const barColor = memberLoadColor(m);
            const barBg = memberBarBg(m);

            return (
              <div
                key={m.id}
                onClick={() => handleSelect(m)}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer transition-all ${
                  isSelected
                    ? "border-blue-500 bg-blue-950/30"
                    : "border-neutral-800 bg-neutral-900 hover:border-neutral-600 hover:bg-neutral-800/60"
                }`}
              >
                {/* Avatar */}
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-sm font-semibold ${fontSemi} ${
                    isSelected ? "bg-blue-600 text-white" : "bg-neutral-700 text-neutral-200"
                  }`}
                >
                  {m.initials}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className={`text-sm text-neutral-100 ${fontSemi}`}>{m.name}</span>
                    {isSuggested && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full bg-green-900/40 text-green-400 border border-green-800/40 ${font}`}>
                        Suggested
                      </span>
                    )}
                    {isHighLoad && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full bg-red-900/40 text-red-400 border border-red-800/40 ${font}`}>
                        High load
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${barBg} max-w-[140px]`}>
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className={`text-[11px] text-neutral-500 ${font}`}>{m.activeTasks} active tasks</span>
                  </div>
                </div>

                {/* Select button */}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); handleSelect(m); }}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs transition-colors ${font} ${
                    isSelected
                      ? "bg-blue-600 text-white"
                      : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700 hover:text-neutral-200 border border-neutral-700"
                  }`}
                >
                  {isSelected ? "Selected" : "Select"}
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-neutral-800">
          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 transition-colors border border-neutral-700 hover:border-neutral-600 ${font}`}
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!selected}
            className={`px-4 py-2 rounded-lg text-sm text-white transition-colors ${font} ${
              selected
                ? "bg-blue-600 hover:bg-blue-500"
                : "bg-neutral-800 text-neutral-600 cursor-not-allowed"
            }`}
          >
            Confirm Assignment
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Shared table components ──────────────────────────────────────────────────

const PAGE_SIZE = 5;

export function RRTable({
  rows,
  showTeamCol = true,
  onAssignClick,
  onRRClick,
  filterKey,
}: {
  rows: RRItem[];
  showTeamCol?: boolean;
  onAssignClick?: (id: string) => void;
  onRRClick?: (id: string) => void;
  filterKey?: string;
}) {
  const [page, setPage] = useState(0);
  useEffect(() => { setPage(0); }, [filterKey]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const paged = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const cols = ["RR ID", "Title", "Type", "Owner", "RR Team Member", ...(showTeamCol ? ["Team"] : []), "Status", "ETA", "CR Presentation Date", "Planned Deployment", ""];

  return (
    <div className="border border-neutral-800 rounded-xl overflow-hidden">
      <table className="w-full text-[12px]">
        <thead>
          <tr className="border-b border-neutral-800 bg-neutral-900">
            {cols.map((h) => (
              <th key={h} className={`px-4 py-3 text-left text-neutral-500 font-medium whitespace-nowrap ${font}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {paged.map((r) => {
            const s = statusConfig[r.status];
            const isUnassigned = r.status === "Unassigned";
            return (
              <tr key={r.id} className="border-b border-neutral-800 last:border-0 hover:bg-neutral-900/60 transition-colors group">
                <td className={`px-4 py-3 whitespace-nowrap ${font}`}>
                  {onRRClick ? (
                    <button
                      onClick={() => onRRClick(r.id)}
                      className="text-blue-400 hover:text-blue-300 hover:underline transition-colors"
                    >
                      {r.displayId}
                    </button>
                  ) : (
                    <span className="text-blue-400">{r.displayId}</span>
                  )}
                </td>
                <td className={`px-4 py-3 text-neutral-50 max-w-[200px] truncate ${font}`}>{r.title}</td>
                <td className={`px-4 py-3 text-neutral-400 ${font}`}>{r.type}</td>
                <td className={`px-4 py-3 whitespace-nowrap ${font}`}>
                  <span className="text-neutral-400">{r.owner || <span className="text-neutral-700">—</span>}</span>
                </td>
                <td className={`px-4 py-3 whitespace-nowrap ${font}`}>
                  {isUnassigned ? (
                    <button
                      onClick={() => onAssignClick?.(r.id)}
                      className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-400 hover:border-blue-600 hover:text-blue-400 hover:bg-blue-950/30 transition-colors ${font}`}
                    >
                      <UserFollow size={11} />
                      Assign
                    </button>
                  ) : (
                    <span className="text-neutral-400">{r.rrTeamMember || <span className="text-neutral-700">—</span>}</span>
                  )}
                </td>
                {showTeamCol && <td className={`px-4 py-3 text-neutral-400 whitespace-nowrap ${font}`}>{r.team}</td>}
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded ${s.cls} ${font}`}>
                    {s.icon}{s.label}
                  </span>
                </td>
                <td className={`px-4 py-3 text-neutral-500 whitespace-nowrap ${font}`}>{r.eta}</td>
                <td className={`px-4 py-3 whitespace-nowrap ${font}`}>
                  {r.crPresentationDate
                    ? <span className="text-neutral-300">{r.crPresentationDate}</span>
                    : <span className="text-neutral-700">NIL</span>}
                </td>
                <td className={`px-4 py-3 whitespace-nowrap ${font}`}>
                  {r.plannedDeployment
                    ? <span className="text-neutral-300">{r.plannedDeployment}</span>
                    : <span className="text-neutral-700">NIL</span>}
                </td>
                <td className="px-4 py-3">
                  <button className="opacity-0 group-hover:opacity-100 transition-opacity text-neutral-600 hover:text-neutral-300">
                    <OverflowMenuHorizontal size={14} />
                  </button>
                </td>
              </tr>
            );
          })}
          {paged.length === 0 && (
            <tr>
              <td colSpan={cols.length} className={`px-4 py-10 text-center text-neutral-600 ${font}`}>
                No items match this filter.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="px-4 py-2.5 border-t border-neutral-800 bg-neutral-900/40 flex items-center justify-between">
        <span className={`text-[11px] text-neutral-600 ${font}`}>
          Showing {rows.length === 0 ? 0 : Math.min(page * PAGE_SIZE + 1, rows.length)}–{Math.min((page + 1) * PAGE_SIZE, rows.length)} of {rows.length}
        </span>
        <div className="flex items-center gap-2">
          <button
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className={`px-2.5 py-1 rounded-lg border border-neutral-800 text-[11px] text-neutral-500 hover:text-neutral-200 hover:border-neutral-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors ${font}`}
          >
            ← Prev
          </button>
          <span className={`text-[11px] text-neutral-500 px-1 ${font}`}>{page + 1} / {totalPages}</span>
          <button
            disabled={page === totalPages - 1}
            onClick={() => setPage((p) => p + 1)}
            className={`px-2.5 py-1 rounded-lg border border-neutral-800 text-[11px] text-neutral-500 hover:text-neutral-200 hover:border-neutral-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors ${font}`}
          >
            Next →
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export function RRTeamManagerPage({ onRRClick }: { onRRClick?: (id: string) => void }) {
  const [filter, setFilter] = useState<FilterKey>("All");
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const { data: serverRRs = [] } = useRRs();
  const updateRR = useUpdateRR();

  const rrs = serverRRs.map(toTableItem);
  const filtered = filter === "All" ? rrs : rrs.filter((r) => r.status === filter);
  const unassignedCount = rrs.filter((r) => r.status === "Unassigned").length;

  function handleAssign(rrId: string, member: Member) {
    updateRR.mutate({ id: rrId, status: "Pending", rr_team_member: member.name });
    setAssigningId(null);
  }

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="mb-6">
          <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>RR Status</h1>
          <p className={`text-neutral-500 text-sm ${font}`}>Oversee all RR requests · assign teams · track escalations</p>
        </div>

        {/* Filter tabs */}
        <div className="flex items-center gap-1 mb-4 bg-neutral-900 border border-neutral-800 rounded-lg p-1 w-fit">
          {(["All", "Unassigned", "In Progress", "Pending", "Completed", "Rejected"] as FilterKey[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-md text-[12px] transition-colors ${font} ${
                filter === f ? "bg-neutral-700 text-neutral-50" : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              {f}
              {f === "Unassigned" && unassignedCount > 0 && (
                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-yellow-900/40 text-yellow-400">
                  {unassignedCount}
                </span>
              )}
            </button>
          ))}
        </div>

        <RRTable rows={filtered} showTeamCol filterKey={filter} onAssignClick={setAssigningId} onRRClick={onRRClick} />
      </div>

      {assigningId && (
        <AssigneePanel
          rrId={assigningId}
          rrLabel={serverRRs.find((r) => r.id === assigningId)?.display_id ?? serverRRs.find((r) => r.id === assigningId)?.title ?? "this RR"}
          onAssign={handleAssign}
          onClose={() => setAssigningId(null)}
        />
      )}
    </div>
  );
}
