import { useState, useEffect, useRef } from "react";
import { useDocumentContext, dashboardApprovalStatuses } from "../../../hooks/useDocumentContext";
import { useAttachments } from "../../../hooks/useAttachments";
import {
  CheckmarkFilled,
  InProgress,
  Time,
  Warning,
  TrashCan,
  AddLarge,
  ChevronDown,
  DocumentAdd,
  Save,
  UserMultiple,
  Close,
  Share,
} from "@carbon/icons-react";
import { useCreateRR, useUpdateRR, useDeleteRR } from "../../../hooks/useRRs";
import type { RRType } from "../sidebar/types";
import { font, fontSemi } from "../../styles/tokens";
import { useRRs, toDashboardItem } from "../../../hooks/useRRs";
import { RRSummaryPanel } from "./RRSummaryPanel";
import { RRFlowTimeline } from "../shared/RRFlowTimeline";

// ── Types ─────────────────────────────────────────────────────────────────────

type RRStatus = "In Progress" | "Pending" | "Completed" | "Rejected" | "Unassigned";
type ApprovalStatus = "approved" | "pending" | "reviewing" | "revise";

interface Approval {
  approver: string;
  status: ApprovalStatus;
}

interface TopsDeploymentInfo {
  crNumber: string;
  crExecutor: string;
  crPresentationDate: string;
  plannedDeployment: string;
}

interface RRDashboardItem {
  id: string;
  displayId: string;
  title: string;
  type: "Minor RR" | "Standard RR";
  status: RRStatus;
  eta: string;
  completion: number;
  developers: string[];
  leads: string[];
  pdms: string[];
  documentApprovals: Approval[];
  sourceApprovals: Approval[];
  lastEdited: { date: string; by: string };
  createdBy: string;
  createdDate: string;
  topsDeploymentInfo?: TopsDeploymentInfo;
}

export interface SavedTeam {
  id: string;
  name: string;
  developers: string[];
  leads: string[];
  pdms: string[];
}


const RR_TYPES: { key: RRType; label: string }[] = [
  { key: "normal",   label: "Normal RR" },
  { key: "minor",    label: "Minor RR"  },
  { key: "bug-fix",  label: "Bug Fix"   },
];

// ── Configs ───────────────────────────────────────────────────────────────────

const rrStatusConfig: Record<RRStatus, { label: string; classes: string; icon: React.ReactNode }> = {
  "In Progress": { label: "In Progress", classes: "bg-blue-900/30 text-blue-400",     icon: <InProgress size={13} /> },
  "Pending":     { label: "Pending",     classes: "bg-yellow-900/30 text-yellow-400", icon: <Time size={13} /> },
  "Completed":   { label: "Completed",   classes: "bg-green-900/30 text-green-400",   icon: <CheckmarkFilled size={13} /> },
  "Rejected":    { label: "Rejected",    classes: "bg-red-900/30 text-red-400",       icon: <Warning size={13} /> },
  "Unassigned":  { label: "Unassigned",  classes: "bg-neutral-800 text-neutral-500",  icon: <Time size={13} /> },
};

const approvalStatusConfig: Record<ApprovalStatus, { label: string; classes: string; icon: React.ReactNode }> = {
  approved:  { label: "Approved",       classes: "bg-green-900/30 text-green-400",  icon: <CheckmarkFilled size={12} /> },
  reviewing: { label: "Reviewing",      classes: "bg-blue-900/30 text-blue-400",    icon: <InProgress size={12} /> },
  pending:   { label: "Pending",        classes: "bg-neutral-800 text-neutral-500", icon: <Time size={12} /> },
  revise:    { label: "Needs Revision", classes: "bg-amber-900/30 text-amber-400",  icon: <Warning size={12} /> },
};

// Infosec is always required; all others default to optional
const INFOSEC = "Infosec Approval";
const initSourceRequired = (rr: RRDashboardItem): Record<string, boolean> =>
  Object.fromEntries(rr.sourceApprovals.map((a) => [a.approver, a.approver === INFOSEC]));

// ── Sub-components ────────────────────────────────────────────────────────────

function InfoCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-4 flex flex-col gap-2.5">
      <span className={`text-[11px] uppercase tracking-wide text-neutral-500 ${font}`}>{label}</span>
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  );
}

function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  const cfg = approvalStatusConfig[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs ${fontSemi} ${cfg.classes}`}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

function TeamPanel({
  title,
  members,
  onUpdate,
  readOnly = false,
}: {
  title: string;
  members: string[];
  onUpdate: (members: string[]) => void;
  readOnly?: boolean;
}) {
  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className={`text-sm text-neutral-50 ${fontSemi}`}>{title}</span>
        <span className={`text-[11px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 ${font}`}>
          {members.length} / 2
        </span>
      </div>
      <div className="flex flex-col gap-2">
        {members.map((email, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="email"
              value={email}
              readOnly={readOnly}
              placeholder="member@company.com"
              onChange={readOnly ? undefined : (e) => {
                const next = [...members];
                next[i] = e.target.value;
                onUpdate(next);
              }}
              className={`flex-1 min-w-0 bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-50 placeholder:text-neutral-600 outline-none transition-colors ${font} ${readOnly ? "cursor-default" : "focus:border-neutral-500"}`}
            />
            {!readOnly && members.length > 1 && (
              <button
                onClick={() => onUpdate(members.filter((_, j) => j !== i))}
                className="shrink-0 text-neutral-600 hover:text-red-400 transition-colors p-1"
              >
                <TrashCan size={13} />
              </button>
            )}
          </div>
        ))}
      </div>
      {!readOnly && members.length < 2 && (
        <button
          onClick={() => onUpdate([...members, ""])}
          className={`flex items-center gap-1.5 mt-2.5 text-[11px] text-neutral-500 hover:text-neutral-300 transition-colors ${font}`}
        >
          <AddLarge size={11} />
          Add member
        </button>
      )}
    </div>
  );
}

// ── Load Team modal ───────────────────────────────────────────────────────────

function LoadTeamModal({
  savedTeams,
  onApply,
  onClose,
}: {
  savedTeams: SavedTeam[];
  onApply: (team: SavedTeam) => void;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    savedTeams.length === 1 ? savedTeams[0].id : null
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
      <div className="w-[480px] bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between px-5 py-4 border-b border-neutral-800">
          <div>
            <h2 className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>Load Saved Team</h2>
            <p className={`text-neutral-500 text-xs mt-0.5 ${font}`}>
              Select a team template to pre-fill Developer, Lead, and PDM members
            </p>
          </div>
          <button onClick={onClose} className="text-neutral-600 hover:text-neutral-300 transition-colors p-1 -mt-0.5">
            <Close size={16} />
          </button>
        </div>

        <div className="px-4 py-3 flex flex-col gap-2 max-h-[320px] overflow-y-auto">
          {savedTeams.length === 0 ? (
            <div className="flex flex-col items-center py-8 gap-2">
              <UserMultiple size={24} className="text-neutral-600" />
              <p className={`text-neutral-500 text-sm ${font}`}>No saved teams yet</p>
              <p className={`text-neutral-600 text-[11px] ${font}`}>Go to Dashboard → My Teams to create one</p>
            </div>
          ) : (
            savedTeams.map((t) => {
              const isSelected = t.id === selectedId;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full flex items-start gap-3 px-4 py-3 rounded-xl border text-left transition-all ${
                    isSelected
                      ? "border-blue-500 bg-blue-950/30"
                      : "border-neutral-800 bg-neutral-900 hover:border-neutral-600 hover:bg-neutral-800/60"
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSelected ? "bg-blue-600" : "bg-neutral-800"}`}>
                    <UserMultiple size={14} className={isSelected ? "text-white" : "text-neutral-400"} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm ${isSelected ? "text-blue-300" : "text-neutral-100"} ${fontSemi}`}>{t.name}</p>
                    <div className={`text-[11px] text-neutral-500 mt-0.5 space-y-0.5 ${font}`}>
                      {t.developers.length > 0 && <p>Dev: {t.developers.join(", ")}</p>}
                      {t.leads.length > 0 && <p>Lead: {t.leads.join(", ")}</p>}
                      {t.pdms.length > 0 && <p>PDM: {t.pdms.join(", ")}</p>}
                    </div>
                  </div>
                  {isSelected && <CheckmarkFilled size={16} className="text-blue-400 shrink-0 mt-0.5" />}
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-neutral-800">
          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 border border-neutral-700 hover:border-neutral-600 transition-colors ${font}`}
          >
            Cancel
          </button>
          <button
            onClick={() => {
              const team = savedTeams.find((t) => t.id === selectedId);
              if (team) onApply(team);
            }}
            disabled={!selectedId}
            className={`px-4 py-2 rounded-lg text-sm text-white transition-colors ${font} ${
              selectedId ? "bg-blue-600 hover:bg-blue-500" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"
            }`}
          >
            Apply Team
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Share Access modal ────────────────────────────────────────────────────────

function ShareAccessModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
      <div className="w-[400px] bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between px-5 py-4 border-b border-neutral-800">
          <div>
            <h2 className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>Share Access</h2>
            <p className={`text-neutral-500 text-xs mt-0.5 ${font}`}>Team members will receive an invite to this RR</p>
          </div>
          <button onClick={onClose} className="text-neutral-600 hover:text-neutral-300 transition-colors p-1 -mt-0.5">
            <Close size={16} />
          </button>
        </div>
        <div className="px-5 py-5 flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-green-900/30 border border-green-800/40 flex items-center justify-center">
            <CheckmarkFilled size={18} className="text-green-400" />
          </div>
          <p className={`text-sm text-neutral-200 text-center ${font}`}>
            Access invitations have been sent to all listed team members.
          </p>
        </div>
        <div className="flex justify-end px-5 py-4 border-t border-neutral-800">
          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-lg text-sm text-white bg-blue-600 hover:bg-blue-500 transition-colors ${font}`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

const EMPTY_RR: RRDashboardItem = {
  id: "", displayId: "", title: "", type: "Standard RR", status: "Pending",
  eta: "", completion: 0, developers: [""], leads: [""], pdms: [""],
  documentApprovals: [], sourceApprovals: [
    { approver: "Source Approval",                 status: "pending" },
    { approver: "Business and Retention Approval", status: "pending" },
    { approver: INFOSEC,                           status: "pending" },
    { approver: "Impact Approval",                 status: "pending" },
    { approver: "Ranger Policy Approval",          status: "pending" },
  ],
  lastEdited: { date: "", by: "" }, createdBy: "", createdDate: "",
};

export function RRDashboardPage({
  rrType,
  onRRTypeChange,
  defaultSelectedId,
  savedTeams,
  onNewRR,
  onExitNewRR,
  onDeleteRR,
  onSelectRR,
  readOnly = false,
  newRR = false,
}: {
  rrType: RRType;
  onRRTypeChange: (t: RRType) => void;
  defaultSelectedId?: string;
  savedTeams: SavedTeam[];
  onNewRR?: () => void;
  onExitNewRR?: (id?: string) => void;
  onDeleteRR?: () => void;
  onSelectRR?: (id: string) => void;
  readOnly?: boolean;
  newRR?: boolean;
}) {
  const { data: serverRRs = [] } = useRRs();
  // readOnly is only ever used for the reviewer-role dashboard (rr-team/privacy/tops/rr-manager,
  // see App.tsx's isRRTeamDashboard) — those roles shouldn't see another user's still-private,
  // never-submitted draft (no display_id yet) just because GET /rrs returns every RR system-wide.
  // The developer/pdm's own dashboard (readOnly=false) legitimately shows drafts — they're
  // the owner still working on them.
  const visibleRRs = readOnly ? serverRRs.filter((r) => r.display_id) : serverRRs;
  const ALL_RRS = visibleRRs.map(toDashboardItem) as RRDashboardItem[];

  const [selectedId, setSelectedId] = useState(defaultSelectedId ?? ALL_RRS[0]?.id ?? "");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const firstRR = newRR ? EMPTY_RR : (ALL_RRS[0] ?? EMPTY_RR);
  const [developers, setDevelopers] = useState<string[]>([...firstRR.developers]);
  const [leads, setLeads] = useState<string[]>([...firstRR.leads]);
  const [pdms, setPdms] = useState<string[]>([...firstRR.pdms]);
  const [sourceRequired, setSourceRequired] = useState<Record<string, boolean>>(
    initSourceRequired(firstRR)
  );
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [loadTeamModalOpen, setLoadTeamModalOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [pendingType, setPendingType] = useState<RRType | null>(null);
  const createRR = useCreateRR();
  const updateRR  = useUpdateRR();
  const deleteRR  = useDeleteRR();

  function handleSaveNewRR() {
    createRR.mutate(
      { title: newTitle.trim() || "Untitled RR", type: "Standard RR", status: "Pending" },
      { onSuccess: (rr) => { setNewTitle(""); onExitNewRR?.(rr.id); } }
    );
  }

  function handleSaveRR() {
    if (!selectedId) return;
    updateRR.mutate({ id: selectedId, members: { developers, leads, pdms } });
  }

  function handleConfirmDelete() {
    if (!selectedId) return;
    deleteRR.mutate(selectedId, {
      onSuccess: () => { setDeleteConfirmOpen(false); onDeleteRR?.(); },
    });
  }

  const dropdownRef = useRef<HTMLDivElement>(null);
  const selected = newRR ? EMPTY_RR : (ALL_RRS.find((r) => r.id === selectedId) ?? ALL_RRS[0] ?? EMPTY_RR);
  const { data: docCtx } = useDocumentContext(newRR ? undefined : selected.id);
  const { data: attachments } = useAttachments(newRR ? undefined : selected.id);

  // Switch to a new defaultSelectedId when the prop changes; also auto-select first RR when data loads
  useEffect(() => {
    setSelectedId(prev => {
      if (defaultSelectedId && ALL_RRS.find((r) => r.id === defaultSelectedId)) return defaultSelectedId;
      if (ALL_RRS.length > 0 && !ALL_RRS.find((r) => r.id === prev)) return ALL_RRS[0].id;
      return prev;
    });
  }, [defaultSelectedId, ALL_RRS.length]);

  // The dashboard shows the first RR as selected until the user picks another, but the rest of the app
  // (RR Form, RR Document, Source Approval…) only learns which RR is open through onSelectRR — which used
  // to fire only on a click. Without a click those pages got "no RR" and Save silently did nothing.
  useEffect(() => {
    if (newRR) return;
    const id = ALL_RRS.find((r) => r.id === selectedId)?.id;
    if (id && id !== defaultSelectedId) onSelectRR?.(id);
  }, [selectedId, ALL_RRS.length, newRR]);

  // Reset team + source required state when switching RRs. It must also run when the server's members
  // arrive: a reviewer opens this page with the RR already chosen (defaultSelectedId), so selectedId never
  // changes when the list loads and the team boxes would stay on the empty first render.
  useEffect(() => {
    setDevelopers([...selected.developers]);
    setLeads([...selected.leads]);
    setPdms([...selected.pdms]);
    setSourceRequired(initSourceRequired(selected));
  }, [selectedId, selected.id, selected.developers.join("|"), selected.leads.join("|"), selected.pdms.join("|")]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [dropdownOpen]);

  const toggleSourceRequired = (approver: string) =>
    setSourceRequired((prev) => ({ ...prev, [approver]: !prev[approver] }));

  const statusCfg = rrStatusConfig[selected.status];
  // The panel used to show "Pending" for every row whatever had happened; take the real status where the portal has one.
  const realStatus = dashboardApprovalStatuses(docCtx, (attachments ?? []).map((f) => f.field_key));
  const visibleSourceApprovals = selected.sourceApprovals
    .map((a) => ({ ...a, status: realStatus[a.approver] ?? a.status }))
    .sort((a, b) => a.approver.localeCompare(b.approver));

  function handleApplyTeam(team: SavedTeam) {
    if (team.developers.length) setDevelopers([...team.developers]);
    if (team.leads.length) setLeads([...team.leads]);
    if (team.pdms.length) setPdms([...team.pdms]);
    setLoadTeamModalOpen(false);
  }

  return (
    <div className={`px-8 py-8 overflow-y-auto h-full ${font}`}>

      {/* ── Header ────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex-1 min-w-0 mr-4">
          <h1 className={`text-2xl text-neutral-50 ${fontSemi}`}>RR Dashboard</h1>
          {newRR ? (
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Enter RR title…"
              className={`mt-2 w-full max-w-md bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
            />
          ) : (
            <p className={`text-sm text-neutral-500 mt-1 ${font}`}>
              {selected.displayId} · {selected.title} · by {selected.createdBy} on {selected.createdDate}
            </p>
          )}
        </div>
        {!readOnly && (
          <div className="flex items-center gap-2 shrink-0">
            {!newRR && (
              <button
                onClick={() => setDeleteConfirmOpen(true)}
                className={`flex items-center gap-2 border border-red-800 text-red-500 hover:bg-red-950/50 rounded-lg px-4 py-2 text-sm transition-colors ${font}`}
              >
                <TrashCan size={16} />
                Delete RR
              </button>
            )}
            <div className="flex flex-col items-end gap-1">
              <button
                onClick={newRR ? handleSaveNewRR : handleSaveRR}
                disabled={newRR ? createRR.isPending : updateRR.isPending}
                className={`flex items-center gap-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 text-white rounded-lg px-4 py-2 text-sm transition-colors ${fontSemi}`}
              >
                <Save size={16} />
                {(newRR ? createRR : updateRR).isPending ? "Saving…" : "Save RR"}
              </button>
              {createRR.isError && (
                <span className={`text-[11px] text-red-400 ${font}`}>
                  {(createRR.error as Error)?.message ?? "Save failed"}
                </span>
              )}
            </div>
            {!newRR && (
              <button
                onClick={onNewRR}
                className={`flex items-center gap-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-lg px-4 py-2 text-sm transition-colors ${fontSemi}`}
              >
                <DocumentAdd size={16} />
                Create New RR
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Toolbar: RR selector + RR Type ───────────────────────────── */}
      <div className="flex items-center gap-3 mb-6">
        {/* Custom RR selector dropdown */}
        <div ref={dropdownRef} className="relative">
          <button
            onClick={() => setDropdownOpen((v) => !v)}
            className={`flex items-center gap-2 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-lg pl-3.5 pr-3 py-2 text-sm text-neutral-50 transition-colors ${font}`}
          >
            {newRR ? (
              <>
                <span className="text-neutral-400 text-[12px]">New</span>
                <span className="text-neutral-600">—</span>
                <span className={`max-w-[260px] truncate italic text-neutral-400 ${font}`}>{newTitle || "Untitled RR"}</span>
              </>
            ) : (
              <>
                <span className="text-neutral-400 text-[12px]">{selected.displayId}</span>
                <span className="text-neutral-600">—</span>
                <span className="max-w-[260px] truncate">{selected.title}</span>
              </>
            )}
            <ChevronDown
              size={14}
              className={`text-neutral-500 transition-transform duration-200 ${dropdownOpen ? "rotate-180" : ""}`}
            />
          </button>

          {dropdownOpen && (
            <div className="absolute left-0 top-full mt-1.5 z-20 bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl shadow-black/50 min-w-[360px] py-1.5 overflow-hidden">
              {ALL_RRS.map((rr) => (
                <button
                  key={rr.id}
                  onClick={() => {
                    if (newRR) { onExitNewRR?.(rr.id); }
                    else { setSelectedId(rr.id); onSelectRR?.(rr.id); }
                    setDropdownOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm text-left transition-colors hover:bg-neutral-800 ${
                    !newRR && rr.id === selectedId ? "text-blue-400" : "text-neutral-200"
                  }`}
                >
                  <span className={`w-[14px] shrink-0 ${font}`}>
                    {!newRR && rr.id === selectedId && <CheckmarkFilled size={14} className="text-blue-400" />}
                  </span>
                  <span className="text-neutral-500 text-[12px] shrink-0">{rr.displayId}</span>
                  <span className={`flex-1 truncate ${font}`}>{rr.title}</span>
                  <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full ${
                    rr.status === "In Progress" ? "bg-blue-900/30 text-blue-400" :
                    rr.status === "Completed"   ? "bg-green-900/30 text-green-400" :
                    rr.status === "Rejected"    ? "bg-red-900/30 text-red-400" :
                    "bg-neutral-800 text-neutral-500"
                  } ${font}`}>{rr.status}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* RR Type segmented control — hidden in read-only mode */}
        {!readOnly && (
          <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 rounded-lg p-1">
            {RR_TYPES.map((t) => (
              <button
                key={t.key}
                onClick={() => {
                  if (t.key === rrType) return;
                  if (newRR) { onRRTypeChange(t.key); return; }
                  setPendingType(t.key);
                }}
                className={`px-3 py-1.5 rounded-md text-[12px] transition-colors ${font} ${
                  rrType === t.key
                    ? "bg-neutral-700 text-neutral-50"
                    : "text-neutral-500 hover:text-neutral-300"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── Empty state ──────────────────────────────────────────────── */}
      {!newRR && ALL_RRS.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <DocumentAdd size={40} className="text-neutral-600" />
          <div className="text-center">
            <p className={`text-neutral-300 text-sm ${fontSemi}`}>No release requests yet</p>
            <p className={`text-neutral-600 text-[12px] mt-1 ${font}`}>Create your first RR to get started</p>
          </div>
          {!readOnly && (
            <button
              onClick={onNewRR}
              className={`flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-5 py-2 text-sm transition-colors ${fontSemi}`}
            >
              <DocumentAdd size={16} />
              Create New RR
            </button>
          )}
        </div>
      )}

      {/* ── Main content (hidden when no RRs yet) ────────────────────── */}
      {(newRR || ALL_RRS.length > 0) && (<>

      {/* ── Stats row ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-4 gap-3 mb-4">
        <InfoCard label="Status">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs self-start ${fontSemi} ${statusCfg.classes}`}>
            {statusCfg.icon}
            {statusCfg.label}
          </span>
        </InfoCard>

        <InfoCard label="ETA">
          <span className={`text-xl text-neutral-50 ${fontSemi}`}>{selected.eta}</span>
        </InfoCard>

        <InfoCard label="Completion">
          <span className={`text-xl text-neutral-50 ${fontSemi}`}>{selected.completion}%</span>
          <div className="w-full bg-neutral-800 rounded-full h-1.5 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${selected.completion === 100 ? "bg-green-500" : "bg-blue-500"}`}
              style={{ width: `${selected.completion}%` }}
            />
          </div>
        </InfoCard>

        <InfoCard label="Last Edited">
          <span className={`text-sm text-neutral-50 ${font}`}>{selected.lastEdited.date}</span>
          <span className={`text-[11px] text-neutral-500 ${font}`}>by {selected.lastEdited.by}</span>
        </InfoCard>
      </div>

      {/* ── Flow ─────────────────────────────────────────────────────── */}
      {!newRR && selected.id && (
        <div className="mb-4">
          <h2 className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 px-0.5 ${font}`}>Flow</h2>
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl">
            <RRFlowTimeline rrId={selected.id} horizontal />
          </div>
        </div>
      )}

      {/* ── Team Members ─────────────────────────────────────────────── */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2 px-0.5">
          <h2 className={`text-[11px] uppercase tracking-wide text-neutral-500 ${font}`}>Team Members</h2>
          {!readOnly && (
            <div className="flex items-center gap-3">
              <button
                onClick={() => setLoadTeamModalOpen(true)}
                className={`flex items-center gap-1.5 text-[11px] text-neutral-500 hover:text-neutral-300 transition-colors ${font}`}
              >
                <UserMultiple size={11} />
                Load Saved Team
              </button>
              <button
                onClick={() => setShareModalOpen(true)}
                className={`flex items-center gap-1.5 text-[11px] text-neutral-500 hover:text-neutral-300 transition-colors ${font}`}
              >
                <Share size={11} />
                Share Access
              </button>
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <TeamPanel title="Developer Team" members={developers} onUpdate={setDevelopers} readOnly={readOnly} />
          <TeamPanel title="Lead Team"      members={leads}      onUpdate={setLeads}      readOnly={readOnly} />
          <TeamPanel title="PDM Team"       members={pdms}       onUpdate={setPdms}       readOnly={readOnly} />
        </div>
      </div>

      {/* ── AI Summary ───────────────────────────────────────────────── */}
      <div className="mb-4">
        <h2 className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 px-0.5 ${font}`}>AI Summary</h2>
        <RRSummaryPanel rrId={selected.id} />
      </div>

      {/* ── Approvals ────────────────────────────────────────────────── */}
      <div>
        <h2 className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 px-0.5 ${font}`}>Approvals</h2>
        <div className="grid grid-cols-2 gap-3">

          {/* Document Approvals */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-1">
              <span className={`text-sm text-neutral-50 ${fontSemi}`}>Document Approvals</span>
              <span className={`text-[11px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 ${font}`}>
                {selected.documentApprovals.filter((a) => a.status === "approved").length} / {selected.documentApprovals.length} approved
              </span>
            </div>
            <div className="mt-3 flex flex-col">
              {selected.documentApprovals.map((a, i) => (
                <div
                  key={a.approver}
                  className={`flex items-center justify-between py-2.5 ${
                    i < selected.documentApprovals.length - 1 ? "border-b border-neutral-800" : ""
                  }`}
                >
                  <span className={`text-sm text-neutral-200 ${font}`}>{a.approver}</span>
                  <ApprovalBadge status={a.status} />
                </div>
              ))}
            </div>

            {/* TOPs Deployment Information — always visible for RRs with a TOPs stage */}
            {selected.documentApprovals.some((a) => a.approver === "TOPs Team") && (
              <div className="mt-4 pt-4 border-t border-neutral-800">
                <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${font}`}>Deployment Information</p>
                <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                  {[
                    { label: "CR Number",            value: selected.topsDeploymentInfo?.crNumber },
                    { label: "CR Executor",           value: selected.topsDeploymentInfo?.crExecutor },
                    { label: "CR Presentation Date",  value: selected.topsDeploymentInfo?.crPresentationDate },
                    { label: "Planned Deployment",    value: selected.topsDeploymentInfo?.plannedDeployment },
                  ].map(({ label, value }) => (
                    <div key={label}>
                      <p className={`text-[10px] text-neutral-600 ${font}`}>{label}</p>
                      <p className={`text-[12px] mt-0.5 ${font} ${value ? "text-neutral-200" : "text-neutral-600"}`}>
                        {value ?? "—"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Source Approvals */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-1">
              <span className={`text-sm text-neutral-50 ${fontSemi}`}>Source Approvals</span>
              <span className={`text-[11px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 ${font}`}>
                {visibleSourceApprovals.filter((a) => sourceRequired[a.approver] && a.status === "approved").length}
                {" / "}
                {visibleSourceApprovals.filter((a) => sourceRequired[a.approver]).length} required approved
              </span>
            </div>
            <div className="mt-3 flex flex-col">
              {visibleSourceApprovals.map((a, i) => {
                const required = sourceRequired[a.approver] ?? false;
                return (
                  <div
                    key={a.approver}
                    className={`flex items-center justify-between py-2.5 ${
                      i < visibleSourceApprovals.length - 1 ? "border-b border-neutral-800" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {/* Infosec is always Required; others toggle */}
                      {a.approver === INFOSEC ? (
                        <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded border ${fontSemi} border-blue-800 text-blue-400 bg-blue-900/20`}>
                          Required
                        </span>
                      ) : !readOnly ? (
                        <button
                          onClick={() => toggleSourceRequired(a.approver)}
                          className={`shrink-0 text-[10px] px-2 py-0.5 rounded border transition-colors ${fontSemi} ${
                            required
                              ? "border-blue-800 text-blue-400 bg-blue-900/20 hover:bg-blue-900/30"
                              : "border-neutral-700 text-neutral-600 hover:border-neutral-600 hover:text-neutral-400"
                          }`}
                        >
                          {required ? "Required" : "Optional"}
                        </button>
                      ) : (
                        <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded border ${fontSemi} ${
                          required
                            ? "border-blue-800 text-blue-400 bg-blue-900/20"
                            : "border-neutral-700 text-neutral-600"
                        }`}>
                          {required ? "Required" : "Optional"}
                        </span>
                      )}
                      <span className={`text-sm ${required ? "text-neutral-200" : "text-neutral-500"} ${font}`}>
                        {a.approver}
                      </span>
                    </div>
                    {required ? (
                      <ApprovalBadge status={a.status} />
                    ) : (
                      <span className={`text-[11px] text-neutral-600 ${font}`}>—</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      </div>

      </>)}

      {pendingType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
          <div className="w-[420px] bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-800">
              <h2 className={`text-neutral-50 text-base ${fontSemi}`}>Change RR type?</h2>
            </div>
            <div className="px-5 py-4">
              <p className={`text-neutral-400 text-sm leading-relaxed ${font}`}>
                Switching to <span className="text-neutral-200">{RR_TYPES.find((t) => t.key === pendingType)?.label}</span> will
                reset your current RR form progress. This cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-neutral-800">
              <button
                onClick={() => setPendingType(null)}
                className={`px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 border border-neutral-700 hover:border-neutral-600 transition-colors ${font}`}
              >
                Cancel
              </button>
              <button
                onClick={() => { onRRTypeChange(pendingType); setPendingType(null); }}
                className={`px-4 py-2 rounded-lg text-sm text-white bg-blue-600 hover:bg-blue-500 transition-colors ${fontSemi}`}
              >
                Change type
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
          <div className="w-[420px] bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-800">
              <h2 className={`text-neutral-50 text-base ${fontSemi}`}>Delete RR?</h2>
            </div>
            <div className="px-5 py-4">
              <p className={`text-neutral-400 text-sm leading-relaxed ${font}`}>
                <span className="text-neutral-200">{selected.displayId} — {selected.title}</span> will be permanently deleted. This cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-neutral-800">
              <button
                onClick={() => setDeleteConfirmOpen(false)}
                className={`px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 border border-neutral-700 hover:border-neutral-600 transition-colors ${font}`}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleteRR.isPending}
                className={`px-4 py-2 rounded-lg text-sm text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 transition-colors ${fontSemi}`}
              >
                {deleteRR.isPending ? "Deleting…" : "Delete RR"}
              </button>
            </div>
          </div>
        </div>
      )}
      {shareModalOpen && <ShareAccessModal onClose={() => setShareModalOpen(false)} />}
      {loadTeamModalOpen && (
        <LoadTeamModal
          savedTeams={savedTeams}
          onApply={handleApplyTeam}
          onClose={() => setLoadTeamModalOpen(false)}
        />
      )}
    </div>
  );
}
