import { useState } from "react";
import { useRRs } from "../../../hooks/useRRs";
import { useDemoRRs, type DemoRR } from "../../../hooks/useDashboards";
import { AnalyticsDashboards } from "../shared/AnalyticsDashboards";
import {
  IbmSecurity,
  CheckmarkFilled,
  InProgress,
  Warning,
  Alarm,
  Time,
  Checkmark,
  Edit,
  Flash,
  ArrowRight,
  Filter,
  Close,
} from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";

// ── Types ─────────────────────────────────────────────────────────────────────

type PrivacyStatus  = "Pending Review" | "Approved" | "Rejected" | "Awaiting Privacy";
type TOPSStatus     = "Pending Review" | "BCR Issued" | "Deployed" | "Approved" | "Awaiting";
type DeployStatus   = "Not Started"   | "Ready"     | "Running"  | "Deployed"  | "Failed";
type RRType         = "Normal RR"     | "Hotfix RR" | "Emergency"| "Minor RR" | "Bug Fix RR";
type FilterKey      = "All" | "Active" | "Completed" | "Rejected" | "Emergency" | "Pending";
type PickerField    = "privacy" | "tops" | "deploy";

interface AdminRR {
  id: string;
  displayId: string;
  title: string;
  type: RRType;
  owner: string;
  rrTeamMember: string;
  submitted: string;
  privacy: PrivacyStatus;
  tops: TOPSStatus;
  deploy: DeployStatus;
  stage: number; // 1–5
}

// ── Data ──────────────────────────────────────────────────────────────────────


// ── Status configs ────────────────────────────────────────────────────────────

const PRIVACY_STATUSES: PrivacyStatus[] = ["Pending Review", "Approved", "Rejected", "Awaiting Privacy"];
const TOPS_STATUSES: TOPSStatus[] = ["Awaiting", "Pending Review", "BCR Issued", "Approved", "Deployed"];
const DEPLOY_STATUSES: DeployStatus[] = ["Not Started", "Ready", "Running", "Deployed", "Failed"];

const privacyCls: Record<PrivacyStatus, string> = {
  "Pending Review":   "bg-yellow-900/30 text-yellow-400 border-yellow-800/40",
  "Approved":         "bg-green-900/30 text-green-400 border-green-800/40",
  "Rejected":         "bg-red-900/30 text-red-400 border-red-800/40",
  "Awaiting Privacy": "bg-neutral-800 text-neutral-500 border-neutral-700",
};
const topsCls: Record<TOPSStatus, string> = {
  "Pending Review": "bg-yellow-900/30 text-yellow-400 border-yellow-800/40",
  "BCR Issued":     "bg-purple-900/30 text-purple-400 border-purple-800/40",
  "Deployed":       "bg-teal-900/30 text-teal-400 border-teal-800/40",
  "Approved":       "bg-green-900/30 text-green-400 border-green-800/40",
  "Awaiting":       "bg-neutral-800 text-neutral-500 border-neutral-700",
};
const deployCls: Record<DeployStatus, string> = {
  "Not Started": "bg-neutral-800 text-neutral-500 border-neutral-700",
  "Ready":       "bg-blue-900/30 text-blue-400 border-blue-800/40",
  "Running":     "bg-yellow-900/30 text-yellow-400 border-yellow-800/40",
  "Deployed":    "bg-green-900/30 text-green-400 border-green-800/40",
  "Failed":      "bg-red-900/30 text-red-400 border-red-800/40",
};
const typeCls: Record<RRType, string> = {
  "Normal RR": "bg-blue-900/30 text-blue-400",
  "Hotfix RR": "bg-orange-900/30 text-orange-400",
  "Bug Fix RR": "bg-orange-900/30 text-orange-400",
  "Emergency": "bg-red-600 text-white",
  "Minor RR":  "bg-purple-900/30 text-purple-400",
};

const STAGES = ["Submitted", "Privacy", "TOPs", "Deploy", "Done"];

// ── Sub-components ────────────────────────────────────────────────────────────

function StatCard({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: number;
  sub: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="flex-1 bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-4 flex items-start gap-4">
      <div className={`w-9 h-9 rounded-lg ${accent} flex items-center justify-center shrink-0 mt-0.5`}>
        {icon}
      </div>
      <div>
        <p className={`text-2xl text-neutral-50 leading-none mb-1 ${fontSemi}`}>{value}</p>
        <p className={`text-[11px] text-neutral-400 ${fontSemi}`}>{label}</p>
        <p className={`text-[10px] text-neutral-600 mt-0.5 ${font}`}>{sub}</p>
      </div>
    </div>
  );
}

function StageBar({ stage }: { stage: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {STAGES.map((_, i) => (
        <div
          key={i}
          className={`h-1.5 flex-1 rounded-full transition-colors ${
            i < stage ? "bg-blue-500" : "bg-neutral-700"
          }`}
        />
      ))}
      <span className={`ml-2 text-[10px] text-neutral-500 shrink-0 ${font}`}>{stage}/{STAGES.length}</span>
    </div>
  );
}

function PickerDropdown<T extends string>({
  options,
  clsMap,
  current,
  onSelect,
  onClose,
}: {
  options: T[];
  clsMap: Record<T, string>;
  current: T;
  onSelect: (v: T) => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="absolute top-full left-0 mt-1 z-50 bg-neutral-950 border border-neutral-700 rounded-xl shadow-2xl overflow-hidden min-w-[170px] py-1">
        <p className={`px-3 py-1.5 text-[10px] uppercase tracking-wide text-neutral-600 border-b border-neutral-800 ${font}`}>
          Override status
        </p>
        {options.map((opt) => (
          <button
            key={opt}
            onClick={() => { onSelect(opt); onClose(); }}
            className={`flex items-center gap-2.5 w-full px-3 py-2 text-left hover:bg-neutral-800/60 transition-colors ${font}`}
          >
            <span className={`text-[10px] px-2 py-0.5 rounded-full border ${clsMap[opt]}`}>{opt}</span>
            {current === opt && <Checkmark size={11} className="ml-auto text-blue-400 shrink-0" />}
          </button>
        ))}
      </div>
    </>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

// One generated RR as an admin-table row. Each column follows the real stage status behind it.
function demoToAdminRR(d: DemoRR): AdminRR {
  const ps = d.privacy_status, ts = d.tops_status, live = !!d.went_live_at;
  const privacy: PrivacyStatus =
    ps === "approved" ? "Approved" : ps === "revise" ? "Rejected" : ps === "reviewing" ? "Pending Review" : "Awaiting Privacy";
  const tops: TOPSStatus =
    live ? "Deployed" : ts === "approved" ? "Approved" : ts === "reviewing" || ts === "revise" ? "Pending Review" : "Awaiting";
  const deploy: DeployStatus =
    live ? "Deployed" : d.rr_state === "rejected" && privacy !== "Rejected" ? "Failed" : ts === "approved" ? "Ready" : "Not Started";
  const stage = live ? 5 : ts === "approved" ? 4 : ps === "approved" ? 3 : d.rr_team_status === "approved" ? 2 : 1;
  return {
    id: d.display_id,
    displayId: d.display_id,
    title: d.title,
    type: d.rr_type === "minor" ? "Minor RR" : d.rr_type === "bug-fix" ? "Bug Fix RR" : "Normal RR",
    owner: d.owner_name ?? "—",
    rrTeamMember: "",
    submitted: d.submitted_at ? new Date(d.submitted_at.replace(" ", "T")).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—",
    privacy, tops, deploy, stage,
  };
}

export function SuperAdminPage() {
  const { data: serverRRs = [] } = useRRs();
  const { data: demoRRs, isError: demoFailed } = useDemoRRs();
  const [overrides, setOverrides] = useState<Record<string, Partial<AdminRR>>>({});
  const [modified, setModified] = useState<Set<string>>(new Set());

  const rrs: AdminRR[] = (demoRRs ? demoRRs.map((d) => ({ ...demoToAdminRR(d), ...overrides[d.display_id] })) : serverRRs.map((rr) => ({
    id: rr.id,
    displayId: rr.display_id ?? rr.id,
    title: rr.title,
    type: (rr.type as RRType) || "Normal RR",
    owner: rr.created_by_name ?? rr.created_by ?? "—",
    rrTeamMember: rr.rr_team_member || "",
    submitted: rr.created_date ? new Date(rr.created_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—",
    privacy: "Pending Review" as PrivacyStatus,
    tops: "Awaiting" as TOPSStatus,
    deploy: "Not Started" as DeployStatus,
    stage: 1,
    ...overrides[rr.id],
  })));
  const [activeFilter, setActiveFilter] = useState<FilterKey>("All");
  const [search, setSearch] = useState("");
  const [picker, setPicker] = useState<{ rrId: string; field: PickerField } | null>(null);

  // ── Derived stats ───────────────────────────────────────────────────────────
  const total           = rrs.length;
  const completed       = rrs.filter((r) => r.deploy === "Deployed").length;
  const rejected        = rrs.filter((r) => r.privacy === "Rejected" || r.deploy === "Failed").length;
  const emergency       = rrs.filter((r) => r.type === "Emergency").length;
  const active          = total - completed - rejected;
  const privacyPending  = rrs.filter((r) => r.privacy === "Pending Review").length;
  const topsPending     = rrs.filter((r) => r.tops === "Pending Review").length;
  const deployReady     = rrs.filter((r) => r.deploy === "Ready").length;
  const modifiedCount   = modified.size;

  // ── Mutations ───────────────────────────────────────────────────────────────
  function updateField(rrId: string, field: PickerField, value: string) {
    setOverrides((prev) => ({ ...prev, [rrId]: { ...prev[rrId], [field]: value } }));
    setModified((prev) => new Set([...prev, `${rrId}.${field}`]));
  }

  function approveAllPrivacyPending() {
    rrs.filter((r) => r.privacy === "Pending Review").forEach((r) => {
      setOverrides((prev) => ({ ...prev, [r.id]: { ...prev[r.id], privacy: "Approved" as PrivacyStatus } }));
      setModified((prev) => new Set([...prev, `${r.id}.privacy`]));
    });
  }

  function approveAllTopsPending() {
    rrs.filter((r) => r.tops === "Pending Review").forEach((r) => {
      setOverrides((prev) => ({ ...prev, [r.id]: { ...prev[r.id], tops: "Approved" as TOPSStatus } }));
      setModified((prev) => new Set([...prev, `${r.id}.tops`]));
    });
  }

  // ── Filtering ───────────────────────────────────────────────────────────────
  const filtered = rrs.filter((r) => {
    const q = search.toLowerCase();
    if (q && !r.id.toLowerCase().includes(q) && !r.title.toLowerCase().includes(q) && !r.owner.toLowerCase().includes(q)) return false;
    switch (activeFilter) {
      case "Active":    return r.deploy !== "Deployed" && r.privacy !== "Rejected" && r.deploy !== "Failed";
      case "Completed": return r.deploy === "Deployed";
      case "Rejected":  return r.privacy === "Rejected" || r.deploy === "Failed";
      case "Emergency": return r.type === "Emergency";
      case "Pending":   return r.stage === 1;
      default:          return true;
    }
  });

  const FILTERS: { key: FilterKey; label: string }[] = [
    { key: "All",       label: "All" },
    { key: "Active",    label: "Active" },
    { key: "Completed", label: "Completed" },
    { key: "Rejected",  label: "Rejected" },
    { key: "Emergency", label: "Emergency" },
    { key: "Pending",   label: "Pending" },
  ];

  return (
    <div className={`flex-1 h-full overflow-y-auto bg-[#000000] px-8 py-8 ${font}`}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-yellow-500/10 border border-yellow-500/30 flex items-center justify-center shrink-0">
            <IbmSecurity size={18} className="text-yellow-400" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 mb-0.5">
              <h1 className={`text-2xl text-neutral-50 ${fontSemi}`}>Admin Overview</h1>
              <span className={`text-[10px] px-2 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 ${fontSemi}`}>
                SUPER ADMIN
              </span>
            </div>
            <p className={`text-sm text-neutral-500 ${font}`}>
              System-wide view of all Release Requests · override approvals and track pipeline progress
            </p>
          </div>
        </div>
        {modifiedCount > 0 && (
          <span className={`text-[11px] px-3 py-1.5 rounded-full bg-yellow-900/20 text-yellow-400 border border-yellow-800/40 flex items-center gap-1.5 ${fontSemi}`}>
            <Edit size={11} />
            {modifiedCount} override{modifiedCount !== 1 ? "s" : ""} applied this session
          </span>
        )}
      </div>

      <p className={`text-[11px] mb-4 ${demoRRs ? "text-green-400" : demoFailed ? "text-amber-400" : "text-neutral-500"}`}>
        {demoRRs
          ? `Showing the ${demoRRs.length} demo RRs behind the analytics dashboard.`
          : demoFailed ? "Couldn't read the demo data, showing the portal's own RRs instead." : "Loading the demo data…"}
      </p>

      {/* ── Analytics dashboards ───────────────────────────────────────────── */}
      <div className="mb-6">
        <h2 className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 px-0.5 ${font}`}>Analytics dashboards</h2>
        <AnalyticsDashboards />
      </div>

      {/* ── Stat cards ─────────────────────────────────────────────────────── */}
      <div className="flex gap-3 mb-5">
        <StatCard label="Total RRs"       value={total}     sub="across all teams"           icon={<Filter size={16} className="text-blue-400" />}           accent="bg-blue-900/20 border border-blue-800/30" />
        <StatCard label="Active"          value={active}    sub="in progress / awaiting"     icon={<InProgress size={16} className="text-orange-400" />}      accent="bg-orange-900/20 border border-orange-800/30" />
        <StatCard label="Completed"       value={completed} sub="deployed to production"     icon={<CheckmarkFilled size={16} className="text-green-400" />}  accent="bg-green-900/20 border border-green-800/30" />
        <StatCard label="Rejected/Failed" value={rejected}  sub="need attention or rework"   icon={<Warning size={16} className="text-red-400" />}            accent="bg-red-900/20 border border-red-800/30" />
        <StatCard label="Emergency"       value={emergency} sub="expedited pipeline"         icon={<Alarm size={16} className="text-rose-400" />}             accent="bg-rose-900/20 border border-rose-800/30" />
      </div>

      {/* ── Quick-action strip ─────────────────────────────────────────────── */}
      {(privacyPending > 0 || topsPending > 0 || deployReady > 0) && (
        <div className="flex items-center gap-3 mb-5 px-5 py-3 bg-neutral-900 border border-neutral-800 rounded-xl">
          <div className="flex items-center gap-1.5 mr-2">
            <Flash size={13} className="text-yellow-400" />
            <span className={`text-[11px] text-neutral-400 ${fontSemi}`}>Quick actions</span>
          </div>

          {privacyPending > 0 && (
            <div className="flex items-center gap-2 pl-3 border-l border-neutral-800">
              <span className={`text-[11px] text-yellow-400 ${font}`}>
                Privacy: <span className={fontSemi}>{privacyPending} pending</span>
              </span>
              <button
                onClick={approveAllPrivacyPending}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-green-300 bg-green-900/20 hover:bg-green-900/40 border border-green-800/40 transition-colors ${font}`}
              >
                <CheckmarkFilled size={11} />
                Approve all
              </button>
            </div>
          )}

          {topsPending > 0 && (
            <div className="flex items-center gap-2 pl-3 border-l border-neutral-800">
              <span className={`text-[11px] text-yellow-400 ${font}`}>
                TOPs: <span className={fontSemi}>{topsPending} pending</span>
              </span>
              <button
                onClick={approveAllTopsPending}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-green-300 bg-green-900/20 hover:bg-green-900/40 border border-green-800/40 transition-colors ${font}`}
              >
                <CheckmarkFilled size={11} />
                Approve all
              </button>
            </div>
          )}

          {deployReady > 0 && (
            <div className="flex items-center gap-2 pl-3 border-l border-neutral-800">
              <span className={`text-[11px] text-blue-400 ${font}`}>
                Deploy: <span className={fontSemi}>{deployReady} ready</span>
              </span>
              <button
                onClick={() => setActiveFilter("Active")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-blue-300 bg-blue-900/20 hover:bg-blue-900/40 border border-blue-800/40 transition-colors ${font}`}
              >
                <ArrowRight size={11} />
                View
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Filters + search ───────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 rounded-lg p-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setActiveFilter(f.key)}
              className={`px-3 py-1.5 rounded-md text-[12px] transition-colors ${font} ${
                activeFilter === f.key
                  ? "bg-neutral-700 text-neutral-50"
                  : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, title, or owner…"
            className={`w-64 bg-neutral-900 border border-neutral-800 rounded-lg pl-3 pr-8 py-2 text-[12px] text-neutral-200 placeholder:text-neutral-600 outline-none focus:border-neutral-600 transition-colors ${font}`}
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-600 hover:text-neutral-400"
            >
              <Close size={12} />
            </button>
          )}
        </div>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
        {/* Table header */}
        <div className="grid grid-cols-[90px_1fr_100px_100px_110px_130px_120px_110px_130px] gap-0 border-b border-neutral-800/80 px-0">
          {["ID", "Title", "Type", "Owner", "RR Team", "Privacy ↓", "TOPs ↓", "Deploy ↓", "Progress"].map((h, i) => (
            <div
              key={h}
              className={`px-4 py-3 text-[10px] uppercase tracking-wide text-neutral-500 ${fontSemi} ${
                i === 0 ? "rounded-tl-xl" : i === 8 ? "rounded-tr-xl" : ""
              }`}
            >
              {h}
            </div>
          ))}
        </div>

        {/* Rows */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center py-12 gap-2">
            <CheckmarkFilled size={24} className="text-neutral-700" />
            <p className={`text-neutral-500 text-sm ${font}`}>No RRs match the current filter</p>
          </div>
        ) : (
          filtered.map((rr, idx) => {
            const isLast = idx === filtered.length - 1;
            const isModPrivacy = modified.has(`${rr.id}.privacy`);
            const isModTops    = modified.has(`${rr.id}.tops`);
            const isModDeploy  = modified.has(`${rr.id}.deploy`);

            return (
              <div
                key={rr.id}
                className={`grid grid-cols-[90px_1fr_100px_100px_110px_130px_120px_110px_130px] items-center gap-0 hover:bg-neutral-800/30 transition-colors ${
                  !isLast ? "border-b border-neutral-800/50" : ""
                }`}
              >
                {/* ID */}
                <div className="px-4 py-3.5">
                  <span className={`text-[11px] text-neutral-400 ${font}`}>{rr.displayId}</span>
                </div>

                {/* Title */}
                <div className="px-4 py-3.5 min-w-0">
                  <p className={`text-[12px] text-neutral-100 truncate ${fontSemi}`}>{rr.title}</p>
                  <p className={`text-[10px] text-neutral-600 mt-0.5 ${font}`}>Submitted {rr.submitted}</p>
                </div>

                {/* Type */}
                <div className="px-4 py-3.5">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full ${typeCls[rr.type]} ${fontSemi}`}>
                    {rr.type}
                  </span>
                </div>

                {/* Owner */}
                <div className="px-4 py-3.5">
                  <span className={`text-[11px] text-neutral-400 ${font}`}>{rr.owner}</span>
                </div>

                {/* RR Team */}
                <div className="px-4 py-3.5">
                  <span className={`text-[11px] text-neutral-500 ${font}`}>{rr.rrTeamMember}</span>
                </div>

                {/* Privacy (override) */}
                <div className="px-4 py-3.5 relative">
                  <button
                    onClick={() => setPicker(picker?.rrId === rr.id && picker.field === "privacy" ? null : { rrId: rr.id, field: "privacy" })}
                    className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-80 transition-opacity ${privacyCls[rr.privacy]} ${fontSemi}`}
                    title="Click to override"
                  >
                    {rr.privacy}
                    {isModPrivacy && <Edit size={9} className="ml-0.5 opacity-70" />}
                  </button>
                  {picker?.rrId === rr.id && picker.field === "privacy" && (
                    <PickerDropdown
                      options={PRIVACY_STATUSES}
                      clsMap={privacyCls}
                      current={rr.privacy}
                      onSelect={(v) => updateField(rr.id, "privacy", v)}
                      onClose={() => setPicker(null)}
                    />
                  )}
                </div>

                {/* TOPs (override) */}
                <div className="px-4 py-3.5 relative">
                  <button
                    onClick={() => setPicker(picker?.rrId === rr.id && picker.field === "tops" ? null : { rrId: rr.id, field: "tops" })}
                    className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-80 transition-opacity ${topsCls[rr.tops]} ${fontSemi}`}
                    title="Click to override"
                  >
                    {rr.tops}
                    {isModTops && <Edit size={9} className="ml-0.5 opacity-70" />}
                  </button>
                  {picker?.rrId === rr.id && picker.field === "tops" && (
                    <PickerDropdown
                      options={TOPS_STATUSES}
                      clsMap={topsCls}
                      current={rr.tops}
                      onSelect={(v) => updateField(rr.id, "tops", v)}
                      onClose={() => setPicker(null)}
                    />
                  )}
                </div>

                {/* Deploy (override) */}
                <div className="px-4 py-3.5 relative">
                  <button
                    onClick={() => setPicker(picker?.rrId === rr.id && picker.field === "deploy" ? null : { rrId: rr.id, field: "deploy" })}
                    className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border cursor-pointer hover:opacity-80 transition-opacity ${deployCls[rr.deploy]} ${fontSemi}`}
                    title="Click to override"
                  >
                    {rr.deploy}
                    {isModDeploy && <Edit size={9} className="ml-0.5 opacity-70" />}
                  </button>
                  {picker?.rrId === rr.id && picker.field === "deploy" && (
                    <PickerDropdown
                      options={DEPLOY_STATUSES}
                      clsMap={deployCls}
                      current={rr.deploy}
                      onSelect={(v) => updateField(rr.id, "deploy", v)}
                      onClose={() => setPicker(null)}
                    />
                  )}
                </div>

                {/* Progress */}
                <div className="px-4 py-3.5">
                  <StageBar stage={rr.stage} />
                </div>
              </div>
            );
          })
        )}
      </div>

      <p className={`text-[10px] text-neutral-700 mt-3 text-right ${font}`}>
        {filtered.length} of {total} RRs · Click any Privacy / TOPs / Deploy badge to override status
      </p>
    </div>
  );
}
