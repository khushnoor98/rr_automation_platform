import { useState } from "react";
import { RRTable } from "./RRTeamManagerPage";
import { useRRs, type ServerRR } from "../../../hooks/useRRs";
import { font, fontSemi } from "../../styles/tokens";
import type { UserRole } from "../sidebar/types";

type MyQueueStatus = "In Progress" | "Pending" | "Completed" | "Rejected" | "Unassigned";
type FilterKey = "All" | MyQueueStatus;

interface RRTeamPageProps {
  role?: UserRole;
  onRRClick?: (id: string) => void;
}

// Maps a reviewer's OWN stage status (reviewing/approved/revise) onto the shared badge
// vocabulary RRTable already renders — "Pending" = it's my turn, "Completed" = I've approved
// it, "Rejected" = I sent it back for revision. Reuses the existing 5-value enum rather than
// inventing new badge colors for what's really the same "where does this sit" concept.
function myStageStatus(rr: ServerRR, role: string): MyQueueStatus | null {
  const stage = rr.stages.find((s) => s.stage_id === role);
  // No stage row for this role at all (still a draft — role's stage doesn't exist until
  // submission), or it hasn't reached this role yet (upstream stage still pending) — either
  // way, it's not genuinely in this reviewer's queue yet.
  if (!stage || stage.status === "pending") return null;
  if (stage.status === "reviewing") return "Pending";
  if (stage.status === "approved")  return "Completed";
  if (stage.status === "revise")    return "Rejected";
  return null;
}

export function RRTeamPage({ role, onRRClick }: RRTeamPageProps) {
  const [filter, setFilter] = useState<FilterKey>("All");
  const { data: serverRRs = [] } = useRRs();

  // Only rr-team/privacy/tops actually own a stage in the pipeline — any other role reaching
  // this page (shouldn't normally happen, sidebarConfig gates it) sees an empty queue rather
  // than every RR in the system.
  const isReviewerRole = role === "rr-team" || role === "privacy" || role === "tops";

  const myRRs = isReviewerRole
    ? serverRRs
        .map((r) => ({ rr: r, status: myStageStatus(r, role) }))
        .filter((x): x is { rr: ServerRR; status: MyQueueStatus } => x.status !== null)
    : [];

  const rows = myRRs.map(({ rr, status }) => ({
    id: rr.id,
    displayId: rr.display_id ?? rr.id,
    title: rr.title,
    type: rr.type,
    team: "RR Team",
    owner: rr.created_by_name ?? rr.created_by,
    rrTeamMember: rr.rr_team_member || "",
    status,
    eta: rr.eta ?? "",
    completion: rr.completion,
    crPresentationDate: rr.tops_info?.cr_presentation_date || undefined,
    plannedDeployment:  rr.tops_info?.planned_deployment   || undefined,
  }));

  const filtered = filter === "All" ? rows : rows.filter((r) => r.status === filter);

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>RR Status</h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              RRs that have reached your review stage — drafts and RRs still upstream of you aren't shown.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 mb-4 bg-neutral-900 border border-neutral-800 rounded-lg p-1 w-fit">
          {(["All", "Pending", "Completed", "Rejected"] as FilterKey[]).map((f) => (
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
