import { CheckmarkFilled, InProgress, Pending, Warning, ArrowRight, Activity } from "@carbon/icons-react";
import type { PageKey } from "../sidebar/types";
import { font, fontSemi } from "../../styles/tokens";
import { useRRStats, type RRActivity } from "../../../hooks/useRRStats";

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

// ─── Open-work bar ────────────────────────────────────────────────────────────
function OpenRow({ name, open, max }: { name: string; open: number; max: number }) {
  const pct = max ? Math.round((open / max) * 100) : 0;
  return (
    <div className="flex items-center gap-3 py-2">
      <span className={`text-[12px] text-neutral-400 w-32 shrink-0 ${font}`}>{name}</span>
      <div className="flex-1 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
        <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <span className={`text-[11px] text-neutral-500 w-16 text-right shrink-0 ${font}`}>{open} open</span>
    </div>
  );
}

const STAGE_NAMES: Record<string, string> = { "rr-team": "RR Team", privacy: "Privacy", tops: "TOPs" };
const STATUS_DOT: Record<string, string> = {
  approved: "bg-green-500", revise: "bg-red-500", reviewing: "bg-blue-500", pending: "bg-yellow-500",
};

function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m}m ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}

function describe(a: RRActivity): { title: string; sub: string } {
  const stage = STAGE_NAMES[a.stage_id] ?? a.stage_id;
  const verb = a.to_status === "approved" ? "approved" : a.to_status === "revise" ? "sent back for revision" : `moved to ${a.to_status}`;
  return { title: `${a.display_id ?? "Draft RR"} ${verb} · ${stage}`, sub: [a.actor, a.detail].filter(Boolean).join(" · ") || "—" };
}

// ─── Main page ────────────────────────────────────────────────────────────────
export function RRManagementPage({ onNavigate }: { onNavigate?: (p: PageKey) => void }) {
  const nav = onNavigate ?? (() => {});
  const { data: st, isError } = useRRStats();
  const open = st?.open_by_stage ?? {};
  const maxOpen = Math.max(1, ...Object.values(open));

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
          <StatCard label="Total RRs" value={st?.total ?? "—"} icon={<Activity size={14} className="text-blue-400" />} color="bg-blue-900/30" />
          <StatCard label="Pending" value={st?.by_state.pending ?? "—"} icon={<Pending size={14} className="text-yellow-400" />} color="bg-yellow-900/30" />
          <StatCard label="In Progress" value={st?.by_state.in_progress ?? "—"} icon={<InProgress size={14} className="text-orange-400" />} color="bg-orange-900/30" />
          <StatCard label="Completed" value={st?.by_state.completed ?? "—"} icon={<CheckmarkFilled size={14} className="text-green-400" />} color="bg-green-900/30" />
          <StatCard label="Rejected" value={st?.by_state.rejected ?? "—"} icon={<Warning size={14} className="text-red-400" />} color="bg-red-900/30" />
        </div>

        {isError && <p className={`text-sm text-red-400 mb-4 ${font}`}>Could not load statistics.</p>}

        {/* Middle row: open work per team + flow metrics */}
        <div className="grid grid-cols-2 gap-4 mb-6">
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <p className={`text-sm font-semibold text-neutral-50 mb-3 ${fontSemi}`}>Open Work by Approval Team</p>
            {Object.entries(STAGE_NAMES).map(([id, name]) => (
              <OpenRow key={id} name={name} open={open[id] ?? 0} max={maxOpen} />
            ))}
          </div>

          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
            <p className={`text-sm font-semibold text-neutral-50 mb-3 ${fontSemi}`}>Flow</p>
            <div className="grid grid-cols-2 gap-3">
              <StatCard label={`Avg cycle time (${st?.completed_count ?? 0} completed)`} value={st?.avg_cycle_days == null ? "—" : `${st.avg_cycle_days} d`} icon={<InProgress size={14} className="text-blue-400" />} color="bg-blue-900/30" />
              <StatCard label="Rework rate" value={st?.rework_rate == null ? "—" : `${st.rework_rate}%`} icon={<Warning size={14} className="text-yellow-400" />} color="bg-yellow-900/30" />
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
            <p className={`text-[11px] text-neutral-600 mb-3 ${font}`}>Latest approval decisions</p>
            {(st?.recent_activity ?? []).length === 0 && (
              <p className={`text-[12px] text-neutral-600 ${font}`}>No approval activity yet.</p>
            )}
            {(st?.recent_activity ?? []).map((a, i) => {
              const d = describe(a);
              return <ActivityItem key={i} title={d.title} sub={d.sub} time={ago(a.created_at)} dot={STATUS_DOT[a.to_status] ?? "bg-neutral-500"} />;
            })}
          </div>

          {/* Quick nav cards */}
          <div className="flex flex-col gap-3">
            <p className={`text-sm font-semibold text-neutral-50 ${fontSemi}`}>
              Quick Navigation
            </p>
            <QuickCard
              title="RR Team Manager"
              desc="Oversee all RR requests, assign teams, track approvals and escalations"
              count={(st?.by_state.pending ?? 0) + (st?.by_state.in_progress ?? 0)}
              onNavigate={nav}
              page="rr-team-manager"
            />
            <QuickCard
              title="RR Team"
              desc="Manage documentation, field completion, and cross-team coordination"
              count={open['rr-team'] ?? 0}
              onNavigate={nav}
              page="rr-team"
            />
            <QuickCard
              title="Dev Team"
              desc="Track pipeline changes, deployment steps, and execution status"
              count={open['tops'] ?? 0}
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
