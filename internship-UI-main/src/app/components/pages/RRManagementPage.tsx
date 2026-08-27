import { CheckmarkFilled, InProgress, Pending, Warning, ArrowRight, Activity } from "@carbon/icons-react";
import type { PageKey } from "../sidebar/types";
import { font, fontSemi } from "../../styles/tokens";

// ─── Stat card ────────────────────────────────────────────────────────────────
function StatCard({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-4 flex flex-col gap-3 hover:border-neutral-700 transition-colors">
      <div className="flex items-center justify-between">
        <span className={`text-xs text-neutral-500 ${font}`}>{label}</span>
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${color}`}>
          {icon}
        </div>
      </div>
      <span className={`text-2xl text-neutral-50 ${fontSemi}`}>{value}</span>
    </div>
  );
}

// ─── Activity feed item ───────────────────────────────────────────────────────
function ActivityItem({
  title,
  sub,
  time,
  dot,
}: {
  title: string;
  sub: string;
  time: string;
  dot: string;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-neutral-800 last:border-0">
      <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dot}`} />
      <div className="flex-1 min-w-0">
        <p className={`text-sm text-neutral-50 ${font}`}>{title}</p>
        <p className={`text-[12px] text-neutral-500 mt-0.5 ${font}`}>{sub}</p>
      </div>
      <span className={`text-[11px] text-neutral-600 shrink-0 ${font}`}>{time}</span>
    </div>
  );
}

// ─── Quick nav card ───────────────────────────────────────────────────────────
function QuickCard({
  title,
  desc,
  count,
  onNavigate,
  page,
}: {
  title: string;
  desc: string;
  count: number;
  onNavigate: (p: PageKey) => void;
  page: PageKey;
}) {
  return (
    <button
      onClick={() => onNavigate(page)}
      className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-4 text-left hover:border-neutral-600 hover:bg-neutral-800/50 transition-all group w-full"
    >
      <div className="flex items-center justify-between mb-2">
        <span className={`text-sm font-semibold text-neutral-50 ${fontSemi}`}>{title}</span>
        <ArrowRight size={14} className="text-neutral-600 group-hover:text-neutral-300 transition-colors" />
      </div>
      <p className={`text-[12px] text-neutral-500 mb-3 ${font}`}>{desc}</p>
      <span
        className={`text-[11px] font-medium px-2 py-0.5 rounded bg-blue-900/30 text-blue-400 ${font}`}
      >
        {count} active
      </span>
    </button>
  );
}

// ─── Workload bar ─────────────────────────────────────────────────────────────
function WorkloadRow({
  name,
  assigned,
  capacity,
}: {
  name: string;
  assigned: number;
  capacity: number;
}) {
  const pct = Math.min(100, Math.round((assigned / capacity) * 100));
  const color = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-yellow-500" : "bg-blue-500";
  return (
    <div className="flex items-center gap-3 py-2">
      <span className={`text-[12px] text-neutral-400 w-32 shrink-0 ${font}`}>{name}</span>
      <div className="flex-1 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${pct}%` }} />
      </div>
      <span className={`text-[11px] text-neutral-500 w-16 text-right shrink-0 ${font}`}>
        {assigned}/{capacity}
      </span>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export function RRManagementPage({ onNavigate }: { onNavigate?: (p: PageKey) => void }) {
  const nav = onNavigate ?? (() => {});

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">

        {/* Header */}
        <div className="mb-6">
          <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>
            RR Management
          </h1>
          <p className={`text-neutral-500 text-sm ${font}`}>
            Central command for all RR activities · workload, assignments, and team status
          </p>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-5 gap-3 mb-6">
          <StatCard label="Total RRs" value={124} icon={<Activity size={14} className="text-blue-400" />} color="bg-blue-900/30" />
          <StatCard label="Pending" value={18} icon={<Pending size={14} className="text-yellow-400" />} color="bg-yellow-900/30" />
          <StatCard label="In Progress" value={31} icon={<InProgress size={14} className="text-orange-400" />} color="bg-orange-900/30" />
          <StatCard label="Completed" value={67} icon={<CheckmarkFilled size={14} className="text-green-400" />} color="bg-green-900/30" />
          <StatCard label="Rejected" value={8} icon={<Warning size={14} className="text-red-400" />} color="bg-red-900/30" />
        </div>

        {/* Middle row: workload + recommended assignment */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          {/* Team workload */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <p className={`text-sm font-semibold text-neutral-50 mb-3 ${fontSemi}`}>
              Team Workload Distribution
            </p>
            <WorkloadRow name="RR Team Manager" assigned={9} capacity={10} />
            <WorkloadRow name="RR Team" assigned={14} capacity={20} />
            <WorkloadRow name="Dev Team" assigned={22} capacity={25} />
          </div>

          {/* Recommended assignment */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <p className={`text-sm font-semibold text-neutral-50 mb-3 ${fontSemi}`}>
              Recommended Team Assignment
            </p>
            <div className="flex flex-col gap-2">
              {[
                { rr: "RR-2024-112", type: "Minor RR", team: "RR Team", reason: "Low complexity, available bandwidth" },
                { rr: "RR-2024-113", type: "Standard RR", team: "Dev Team", reason: "Data pipeline changes required" },
                { rr: "RR-2024-114", type: "Standard RR", team: "RR Team Manager", reason: "Cross-team approval needed" },
              ].map((r) => (
                <div key={r.rr} className="flex items-start justify-between gap-3 bg-neutral-800/50 rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`text-[12px] font-medium text-neutral-50 ${font}`}>{r.rr}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-700 text-neutral-400 ${font}`}>{r.type}</span>
                    </div>
                    <p className={`text-[11px] text-neutral-600 mt-0.5 ${font}`}>{r.reason}</p>
                  </div>
                  <span className={`text-[11px] text-blue-400 bg-blue-900/20 px-2 py-0.5 rounded shrink-0 ${font}`}>
                    → {r.team}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom row: activity + quick nav */}
        <div className="grid grid-cols-2 gap-4">
          {/* Recent activity */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <p className={`text-sm font-semibold text-neutral-50 mb-1 ${fontSemi}`}>
              Recent Activity
            </p>
            <p className={`text-[11px] text-neutral-600 mb-3 ${font}`}>Latest task updates</p>
            <ActivityItem title="RR-2024-109 approved by Infosec" sub="Source approval · Ranger policy added" time="2m ago" dot="bg-green-500" />
            <ActivityItem title="RR-2024-111 moved to In Progress" sub="Dev Team · D. Sharma assigned" time="18m ago" dot="bg-blue-500" />
            <ActivityItem title="RR-2024-107 deployment failed" sub="Rollback initiated · reprocessing triggered" time="1h ago" dot="bg-red-500" />
            <ActivityItem title="Minor RR-2024-108 submitted" sub="RR Team · awaiting business approval" time="2h ago" dot="bg-yellow-500" />
            <ActivityItem title="RR-2024-105 completed" sub="All sections signed off · archived" time="5h ago" dot="bg-neutral-500" />
          </div>

          {/* Quick nav cards */}
          <div className="flex flex-col gap-3">
            <p className={`text-sm font-semibold text-neutral-50 ${fontSemi}`}>
              Quick Navigation
            </p>
            <QuickCard
              title="RR Team Manager"
              desc="Oversee all RR requests, assign teams, track approvals and escalations"
              count={9}
              onNavigate={nav}
              page="rr-team-manager"
            />
            <QuickCard
              title="RR Team"
              desc="Manage documentation, field completion, and cross-team coordination"
              count={14}
              onNavigate={nav}
              page="rr-team"
            />
            <QuickCard
              title="Dev Team"
              desc="Track pipeline changes, deployment steps, and execution status"
              count={22}
              onNavigate={nav}
              page="rr-dev-team"
            />
          </div>
        </div>

        <div className="h-8" />
      </div>
    </div>
  );
}
