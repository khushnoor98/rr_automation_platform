import { useState } from "react";
import { useMyApprovals, usePatchSourceRequest, usePatchImpactNotification, usePatchARBMeeting } from "../../../hooks/useApprovalRequests";
import {
  CheckmarkFilled,
  Time,
  CloseFilled,
  DataBase,
  Checkmark,
  Close,
  Calendar,
  UserMultiple,
  Locked,
  Unlocked,
  Video,
  BuildingInsights_3,
} from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";

// ── Types ─────────────────────────────────────────────────────────────────────

type AccessRequestStatus = "pending" | "approved" | "denied";
type ImpactStatus = "pending" | "approved" | "rejected";
type TabKey = "owned" | "impact" | "arb" | "pending" | "given";
type PendingFilter = "all" | "source" | "impact" | "arb";

interface AccessRequest {
  id: string;
  requestedBy: string;
  rrId: string;
  rrTitle: string;
  justification: string;
  submittedDate: string;
  status: AccessRequestStatus;
  denialReason?: string;
  resolvedDate?: string;
}

interface OwnedDatabase {
  path: string;
  description: string;
  requests: AccessRequest[];
}

interface ImpactNotification {
  id: string;
  team: string;
  email: string;
  rrId: string;
  rrTitle: string;
  impactDescription: string;
  notifiedDate: string;
  status: ImpactStatus;
  rejectionReason?: string;
}

interface ARBMeeting {
  id: string;
  rrId: string;
  rrTitle: string;
  meetingIso: string;
  meetingDisplayDate: string;
  meetingTime: string;
  meetingType: "Virtual" | "In-Person";
  attendees: string[];
  approved: boolean;
  rejected: boolean;
  rejectionReason?: string;
  agenda?: string;
}


// ── Configs ───────────────────────────────────────────────────────────────────

const statusConfig: Record<AccessRequestStatus, { label: string; classes: string; icon: React.ReactNode }> = {
  pending:  { label: "Pending",  classes: "bg-yellow-900/30 text-yellow-400", icon: <Time size={12} /> },
  approved: { label: "Approved", classes: "bg-green-900/30 text-green-400",   icon: <CheckmarkFilled size={12} /> },
  denied:   { label: "Denied",   classes: "bg-red-900/30 text-red-400",       icon: <CloseFilled size={12} /> },
};

const impactStatusConfig: Record<ImpactStatus, { label: string; classes: string; icon: React.ReactNode }> = {
  pending:  { label: "Pending",  classes: "bg-yellow-900/30 text-yellow-400 border border-yellow-800/40", icon: <Time size={12} /> },
  approved: { label: "Approved", classes: "bg-green-900/30 text-green-400 border border-green-800/40",   icon: <CheckmarkFilled size={12} /> },
  rejected: { label: "Rejected", classes: "bg-red-900/30 text-red-400 border border-red-800/40",         icon: <CloseFilled size={12} /> },
};

const TABS: { key: TabKey; label: string }[] = [
  { key: "owned",   label: "Tables Owned"     },
  { key: "impact",  label: "Impact Approvals" },
  { key: "arb",     label: "ARB Approval"     },
  { key: "pending", label: "Approvals Pending" },
  { key: "given",   label: "Approvals Given"  },
];

// ── Shared reason modal ───────────────────────────────────────────────────────

function ReasonModal({
  title,
  subtitle,
  actionLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  subtitle: string;
  actionLabel: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
      <div className="w-[440px] bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between px-5 py-4 border-b border-neutral-800">
          <div>
            <h2 className={`text-neutral-50 text-base ${fontSemi}`}>{title}</h2>
            <p className={`text-neutral-500 text-xs mt-0.5 ${font}`}>{subtitle}</p>
          </div>
          <button onClick={onClose} className="text-neutral-600 hover:text-neutral-300 transition-colors p-1 -mt-0.5">
            <Close size={16} />
          </button>
        </div>
        <div className="px-5 py-5">
          <label className={`block text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${font}`}>Reason</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Provide a reason…"
            rows={4}
            className={`w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 resize-none transition-colors ${font}`}
          />
        </div>
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-neutral-800">
          <button onClick={onClose} className={`px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 border border-neutral-700 hover:border-neutral-600 transition-colors ${font}`}>
            Cancel
          </button>
          <button
            onClick={() => onConfirm(reason.trim())}
            disabled={!reason.trim()}
            className={`px-4 py-2 rounded-lg text-sm text-white transition-colors ${font} ${reason.trim() ? "bg-red-700 hover:bg-red-600" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"}`}
          >
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Request row (source access) ───────────────────────────────────────────────

function RequestRow({
  req,
  dbPath,
  onApprove,
  onDenyClick,
}: {
  req: AccessRequest;
  dbPath: string;
  onApprove?: (reqId: string) => void;
  onDenyClick?: (reqId: string) => void;
}) {
  const cfg = statusConfig[req.status];
  const isPending = req.status === "pending";

  return (
    <div className="flex items-start gap-5 px-6 py-4 border-b border-neutral-800/60 last:border-0">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1.5">
          <span className={`text-sm text-neutral-100 ${fontSemi}`}>{req.requestedBy}</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{req.rrId}</span>
          <span className={`text-[11px] text-neutral-500 ${font}`}>{req.rrTitle}</span>
        </div>
        <div className="bg-neutral-800/50 rounded-lg px-3 py-2 mb-1.5">
          <p className={`text-[12px] text-neutral-400 leading-relaxed ${font}`}>"{req.justification}"</p>
        </div>
        <div className="flex items-center gap-3">
          <p className={`text-[11px] text-neutral-600 ${font}`}>Submitted {req.submittedDate}</p>
          {req.resolvedDate && <p className={`text-[11px] text-neutral-600 ${font}`}>· Resolved {req.resolvedDate}</p>}
          <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-500 ${font}`}>
            {dbPath.split(".").slice(-1)[0]}
          </span>
        </div>
        {req.denialReason && (
          <div className="mt-2 bg-red-950/20 border border-red-900/30 rounded-lg px-3 py-2">
            <p className={`text-[11px] text-red-400 ${font}`}>
              <span className={fontSemi}>Reason: </span>{req.denialReason}
            </p>
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0 pt-0.5">
        <span className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full ${fontSemi} ${cfg.classes}`}>
          {cfg.icon}
          {cfg.label}
        </span>
        {isPending && onApprove && onDenyClick && (
          <>
            <button onClick={() => onApprove(req.id)} className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] text-green-300 bg-green-900/20 hover:bg-green-900/40 border border-green-800/40 transition-colors ${font}`}>
              <Checkmark size={12} />
              Approve
            </button>
            <button onClick={() => onDenyClick(req.id)} className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] text-red-300 bg-red-900/20 hover:bg-red-900/40 border border-red-800/40 transition-colors ${font}`}>
              <CloseFilled size={12} />
              Deny
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Tables Owned tab ──────────────────────────────────────────────────────────

function TablesOwned({ databases }: { databases: OwnedDatabase[] }) {
  return (
    <div className="flex flex-col gap-4">
      {databases.map((db) => {
        const pending  = db.requests.filter((r) => r.status === "pending").length;
        const approved = db.requests.filter((r) => r.status === "approved").length;
        const denied   = db.requests.filter((r) => r.status === "denied").length;
        return (
          <div key={db.path} className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            <div className="flex items-center gap-3 px-6 py-5">
              <div className="w-10 h-10 rounded-lg bg-blue-900/20 border border-blue-800/30 flex items-center justify-center shrink-0">
                <DataBase size={18} className="text-blue-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm text-neutral-50 ${fontSemi}`}>{db.path}</p>
                <p className={`text-[11px] text-neutral-500 mt-0.5 ${font}`}>{db.description}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {pending > 0 && <span className={`text-[11px] px-2.5 py-1 rounded-full bg-yellow-900/30 text-yellow-400 border border-yellow-800/40 ${fontSemi}`}>{pending} pending</span>}
                {approved > 0 && <span className={`text-[11px] px-2.5 py-1 rounded-full bg-green-900/30 text-green-400 border border-green-800/40 ${fontSemi}`}>{approved} approved</span>}
                {denied > 0 && <span className={`text-[11px] px-2.5 py-1 rounded-full bg-red-900/30 text-red-400 border border-red-800/40 ${fontSemi}`}>{denied} denied</span>}
                {db.requests.length === 0 && <span className={`text-[11px] text-neutral-600 ${font}`}>No requests</span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Impact Approvals tab (pending only — resolved items move to Given) ────────

function ImpactApprovalsTab({
  notifications,
  onApprove,
  onRejectClick,
}: {
  notifications: ImpactNotification[];
  onApprove: (id: string) => void;
  onRejectClick: (id: string) => void;
}) {
  const pending = notifications.filter((n) => n.status === "pending");
  const teams = Array.from(new Set(pending.map((n) => n.team)));

  if (pending.length === 0) return (
    <div className="flex flex-col items-center py-16 gap-2">
      <CheckmarkFilled size={28} className="text-green-600" />
      <p className={`text-neutral-400 text-sm ${font}`}>All impact approvals resolved</p>
      <p className={`text-neutral-600 text-[12px] ${font}`}>Check Approvals Given for resolved items</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 px-5 py-3 bg-neutral-900 border border-neutral-800 rounded-xl">
        <div className="w-8 h-8 rounded-lg bg-blue-900/20 border border-blue-800/30 flex items-center justify-center shrink-0">
          <UserMultiple size={16} className="text-blue-400" />
        </div>
        <div className="flex-1 min-w-0">
          <p className={`text-sm text-neutral-100 ${fontSemi}`}>RR-2024-112 · Hive partition rewrite — analytics</p>
          <p className={`text-[11px] text-neutral-500 mt-0.5 ${font}`}>
            {pending.length} pending · {notifications.length} recipients across {teams.length} teams
          </p>
        </div>
      </div>

      <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
        {pending.map((n, idx) => {
          const prevTeam = idx > 0 ? pending[idx - 1].team : null;
          const showTeamHeader = n.team !== prevTeam;
          return (
            <div key={n.id}>
              {showTeamHeader && (
                <div className="flex items-center gap-2 px-6 py-2 bg-neutral-800/40 border-b border-neutral-800/60">
                  <UserMultiple size={12} className="text-neutral-500" />
                  <span className={`text-[11px] uppercase tracking-wide text-neutral-500 ${fontSemi}`}>{n.team}</span>
                </div>
              )}
              <div className="flex items-start gap-5 px-6 py-4 border-b border-neutral-800/40 last:border-0">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
                    <span className={`text-sm text-neutral-100 ${fontSemi}`}>{n.email}</span>
                    <span className={`text-[11px] text-neutral-500 ${font}`}>· notified {n.notifiedDate}</span>
                  </div>
                  <div className="bg-neutral-800/50 rounded-lg px-3 py-2">
                    <p className={`text-[12px] text-neutral-400 leading-relaxed ${font}`}>{n.impactDescription}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  <button onClick={() => onApprove(n.id)} className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] text-green-300 bg-green-900/20 hover:bg-green-900/40 border border-green-800/40 transition-colors ${font}`}>
                    <Checkmark size={12} />
                    Approve
                  </button>
                  <button onClick={() => onRejectClick(n.id)} className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] text-red-300 bg-red-900/20 hover:bg-red-900/40 border border-red-800/40 transition-colors ${font}`}>
                    <CloseFilled size={12} />
                    Reject
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── ARB Approval tab (pending only — resolved items move to Given) ─────────────

function ARBApprovalTab({
  meetings,
  onApprove,
  onRejectClick,
}: {
  meetings: ARBMeeting[];
  onApprove: (id: string) => void;
  onRejectClick: (id: string) => void;
}) {
  const pending = meetings.filter((m) => !m.approved && !m.rejected);

  if (pending.length === 0) return (
    <div className="flex flex-col items-center py-16 gap-2">
      <CheckmarkFilled size={28} className="text-green-600" />
      <p className={`text-neutral-400 text-sm ${font}`}>All ARB reviews resolved</p>
      <p className={`text-neutral-600 text-[12px] ${font}`}>Check Approvals Given for resolved items</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {pending.map((meeting) => {
        const meetingPassed = new Date() >= new Date(meeting.meetingIso);
        return (
          <div key={meeting.id} className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            <div className="flex items-start justify-between px-6 py-5 border-b border-neutral-800/60">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-900/20 border border-blue-800/30 flex items-center justify-center shrink-0 mt-0.5">
                  <Calendar size={18} className="text-blue-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-0.5">
                    <span className={`text-sm text-neutral-100 ${fontSemi}`}>{meeting.rrTitle}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{meeting.rrId}</span>
                  </div>
                  <p className={`text-[11px] text-neutral-500 ${font}`}>Architecture Review Board</p>
                </div>
              </div>
              {meetingPassed ? (
                <span className={`inline-flex items-center gap-1.5 text-[11px] px-3 py-1.5 rounded-full bg-blue-900/30 text-blue-400 border border-blue-800/40 ${fontSemi}`}>
                  <Unlocked size={12} />
                  Meeting complete
                </span>
              ) : (
                <span className={`inline-flex items-center gap-1.5 text-[11px] px-3 py-1.5 rounded-full bg-neutral-800 text-neutral-400 border border-neutral-700 ${fontSemi}`}>
                  <Locked size={12} />
                  Awaiting meeting
                </span>
              )}
            </div>

            <div className="px-6 py-5 flex flex-col gap-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-neutral-800/50 rounded-lg px-4 py-3">
                  <p className={`text-[10px] uppercase tracking-wide text-neutral-500 mb-1 ${font}`}>Date</p>
                  <p className={`text-sm text-neutral-100 ${fontSemi}`}>{meeting.meetingDisplayDate}</p>
                </div>
                <div className="bg-neutral-800/50 rounded-lg px-4 py-3">
                  <p className={`text-[10px] uppercase tracking-wide text-neutral-500 mb-1 ${font}`}>Time</p>
                  <p className={`text-sm text-neutral-100 ${fontSemi}`}>{meeting.meetingTime}</p>
                </div>
                <div className="bg-neutral-800/50 rounded-lg px-4 py-3">
                  <p className={`text-[10px] uppercase tracking-wide text-neutral-500 mb-1 ${font}`}>Format</p>
                  <div className="flex items-center gap-1.5">
                    {meeting.meetingType === "Virtual" ? <Video size={13} className="text-neutral-400" /> : <BuildingInsights_3 size={13} className="text-neutral-400" />}
                    <p className={`text-sm text-neutral-100 ${fontSemi}`}>{meeting.meetingType}</p>
                  </div>
                </div>
              </div>

              {meeting.agenda && (
                <div>
                  <p className={`text-[10px] uppercase tracking-wide text-neutral-500 mb-1.5 ${font}`}>Agenda</p>
                  <p className={`text-[12px] text-neutral-400 leading-relaxed ${font}`}>{meeting.agenda}</p>
                </div>
              )}

              <div>
                <p className={`text-[10px] uppercase tracking-wide text-neutral-500 mb-2 ${font}`}>Attendees</p>
                <div className="flex flex-wrap gap-2">
                  {meeting.attendees.map((a) => (
                    <span key={a} className={`text-[11px] px-2.5 py-1 rounded-full bg-neutral-800 border border-neutral-700 text-neutral-400 ${font}`}>{a}</span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-neutral-800/60">
                {meetingPassed ? (
                  <div className="flex items-center gap-2">
                    <Unlocked size={14} className="text-blue-400" />
                    <p className={`text-[12px] text-neutral-400 ${font}`}>Meeting has concluded — approval available</p>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Locked size={14} className="text-neutral-600" />
                    <p className={`text-[12px] text-neutral-500 ${font}`}>
                      Approval unlocks after the meeting on{" "}
                      <span className={`text-neutral-400 ${fontSemi}`}>{meeting.meetingDisplayDate}</span>
                    </p>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onApprove(meeting.id)}
                    disabled={!meetingPassed}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-colors ${font} ${meetingPassed ? "bg-blue-600 hover:bg-blue-500 text-white" : "bg-neutral-800 text-neutral-600 border border-neutral-700 cursor-not-allowed"}`}
                  >
                    <Checkmark size={14} />
                    Approve
                  </button>
                  <button
                    onClick={() => onRejectClick(meeting.id)}
                    disabled={!meetingPassed}
                    className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-colors ${font} ${meetingPassed ? "bg-red-900/30 hover:bg-red-900/50 text-red-300 border border-red-800/40" : "bg-neutral-800 text-neutral-600 border border-neutral-700 cursor-not-allowed"}`}
                  >
                    <CloseFilled size={14} />
                    Reject
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Approvals Pending tab (unified, filtered by source / impact / arb) ─────────

function ApprovalsPending({
  databases,
  impactNotifications,
  arbMeetings,
  onApproveSource,
  onDenySourceClick,
  onApproveImpact,
  onRejectImpactClick,
  onApproveARB,
  onRejectARBClick,
}: {
  databases: OwnedDatabase[];
  impactNotifications: ImpactNotification[];
  arbMeetings: ARBMeeting[];
  onApproveSource: (dbPath: string, reqId: string) => void;
  onDenySourceClick: (dbPath: string, reqId: string) => void;
  onApproveImpact: (id: string) => void;
  onRejectImpactClick: (id: string) => void;
  onApproveARB: (id: string) => void;
  onRejectARBClick: (id: string) => void;
}) {
  const [filter, setFilter] = useState<PendingFilter>("all");

  const pendingSource = databases.flatMap((db) => db.requests.filter((r) => r.status === "pending").map((r) => ({ ...r, dbPath: db.path })));
  const pendingImpact = impactNotifications.filter((n) => n.status === "pending");
  const pendingARB    = arbMeetings.filter((m) => !m.approved && !m.rejected);

  const filters: { key: PendingFilter; label: string; count: number }[] = [
    { key: "all",    label: "All",    count: pendingSource.length + pendingImpact.length + pendingARB.length },
    { key: "source", label: "Source", count: pendingSource.length },
    { key: "impact", label: "Impact", count: pendingImpact.length },
    { key: "arb",    label: "ARB",    count: pendingARB.length },
  ];

  const showSource = filter === "all" || filter === "source";
  const showImpact = filter === "all" || filter === "impact";
  const showARB    = filter === "all" || filter === "arb";

  const totalFiltered =
    (showSource ? pendingSource.length : 0) +
    (showImpact ? pendingImpact.length : 0) +
    (showARB    ? pendingARB.length    : 0);

  return (
    <div className="flex flex-col gap-4">
      {/* Filter chips */}
      <div className="flex items-center gap-2">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] border transition-colors ${font} ${
              filter === f.key
                ? "bg-neutral-700 border-neutral-600 text-neutral-50"
                : "bg-neutral-900 border-neutral-800 text-neutral-500 hover:text-neutral-300"
            }`}
          >
            {f.label}
            {f.count > 0 && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${filter === f.key ? "bg-neutral-600 text-neutral-200" : "bg-yellow-900/40 text-yellow-400"} ${fontSemi}`}>
                {f.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {totalFiltered === 0 && (
        <div className="flex flex-col items-center py-16 gap-2">
          <CheckmarkFilled size={28} className="text-green-600" />
          <p className={`text-neutral-400 text-sm ${font}`}>No pending {filter === "all" ? "" : filter + " "}approvals</p>
          <p className={`text-neutral-600 text-[12px] ${font}`}>All requests have been resolved</p>
        </div>
      )}

      {showSource && pendingSource.length > 0 && (
        <div>
          {filter === "all" && <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${fontSemi}`}>Source Access</p>}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            {pendingSource.map((item) => (
              <RequestRow
                key={item.id}
                req={item}
                dbPath={item.dbPath}
                onApprove={(reqId) => onApproveSource(item.dbPath, reqId)}
                onDenyClick={(reqId) => onDenySourceClick(item.dbPath, reqId)}
              />
            ))}
          </div>
        </div>
      )}

      {showImpact && pendingImpact.length > 0 && (
        <div>
          {filter === "all" && <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${fontSemi}`}>Impact</p>}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            {pendingImpact.map((n) => (
              <div key={n.id} className="flex items-start gap-5 px-6 py-4 border-b border-neutral-800/60 last:border-0">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1.5">
                    <span className={`text-sm text-neutral-100 ${fontSemi}`}>{n.email}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{n.team}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{n.rrId}</span>
                  </div>
                  <div className="bg-neutral-800/50 rounded-lg px-3 py-2">
                    <p className={`text-[12px] text-neutral-400 leading-relaxed ${font}`}>{n.impactDescription}</p>
                  </div>
                  <p className={`text-[11px] text-neutral-600 mt-1.5 ${font}`}>Notified {n.notifiedDate}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  <button onClick={() => onApproveImpact(n.id)} className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] text-green-300 bg-green-900/20 hover:bg-green-900/40 border border-green-800/40 transition-colors ${font}`}>
                    <Checkmark size={12} />
                    Approve
                  </button>
                  <button onClick={() => onRejectImpactClick(n.id)} className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] text-red-300 bg-red-900/20 hover:bg-red-900/40 border border-red-800/40 transition-colors ${font}`}>
                    <CloseFilled size={12} />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showARB && pendingARB.length > 0 && (
        <div>
          {filter === "all" && <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${fontSemi}`}>ARB</p>}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            {pendingARB.map((m) => {
              const meetingPassed = new Date() >= new Date(m.meetingIso);
              return (
                <div key={m.id} className="flex items-start gap-5 px-6 py-4 border-b border-neutral-800/60 last:border-0">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className={`text-sm text-neutral-100 ${fontSemi}`}>{m.rrTitle}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{m.rrId}</span>
                    </div>
                    <p className={`text-[11px] text-neutral-500 ${font}`}>{m.meetingDisplayDate} · {m.meetingTime}</p>
                    {!meetingPassed && <p className={`text-[11px] text-neutral-600 mt-1 ${font}`}>Approval unlocks after meeting</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 pt-0.5">
                    <button
                      onClick={() => onApproveARB(m.id)}
                      disabled={!meetingPassed}
                      className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] transition-colors ${font} ${meetingPassed ? "text-green-300 bg-green-900/20 hover:bg-green-900/40 border border-green-800/40" : "text-neutral-600 bg-neutral-800 border border-neutral-700 cursor-not-allowed"}`}
                    >
                      <Checkmark size={12} />
                      Approve
                    </button>
                    <button
                      onClick={() => onRejectARBClick(m.id)}
                      disabled={!meetingPassed}
                      className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-[12px] transition-colors ${font} ${meetingPassed ? "text-red-300 bg-red-900/20 hover:bg-red-900/40 border border-red-800/40" : "text-neutral-600 bg-neutral-800 border border-neutral-700 cursor-not-allowed"}`}
                    >
                      <CloseFilled size={12} />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Approvals Given tab (unified resolved view) ───────────────────────────────

function ApprovalsGiven({
  databases,
  impactNotifications,
  arbMeetings,
}: {
  databases: OwnedDatabase[];
  impactNotifications: ImpactNotification[];
  arbMeetings: ARBMeeting[];
}) {
  const resolvedSource = databases.flatMap((db) => db.requests.filter((r) => r.status !== "pending").map((r) => ({ ...r, dbPath: db.path })));
  const resolvedImpact = impactNotifications.filter((n) => n.status !== "pending");
  const resolvedARB    = arbMeetings.filter((m) => m.approved || m.rejected);

  if (resolvedSource.length + resolvedImpact.length + resolvedARB.length === 0) return (
    <div className="flex flex-col items-center py-16 gap-2">
      <Time size={28} className="text-neutral-600" />
      <p className={`text-neutral-400 text-sm ${font}`}>No resolved approvals yet</p>
      <p className={`text-neutral-600 text-[12px] ${font}`}>Resolved requests will appear here</p>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {resolvedSource.length > 0 && (
        <div>
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${fontSemi}`}>Source Access</p>
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            {resolvedSource.map((item) => <RequestRow key={item.id} req={item} dbPath={item.dbPath} />)}
          </div>
        </div>
      )}

      {resolvedImpact.length > 0 && (
        <div>
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${fontSemi}`}>Impact</p>
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            {resolvedImpact.map((n) => {
              const cfg = impactStatusConfig[n.status];
              return (
                <div key={n.id} className="flex items-start gap-5 px-6 py-4 border-b border-neutral-800/60 last:border-0">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <span className={`text-sm text-neutral-100 ${fontSemi}`}>{n.email}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{n.team}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{n.rrId}</span>
                    </div>
                    <div className="bg-neutral-800/50 rounded-lg px-3 py-2 mb-1.5">
                      <p className={`text-[12px] text-neutral-400 leading-relaxed ${font}`}>{n.impactDescription}</p>
                    </div>
                    {n.rejectionReason && (
                      <div className="mt-1 bg-red-950/20 border border-red-900/30 rounded-lg px-3 py-2">
                        <p className={`text-[11px] text-red-400 ${font}`}>
                          <span className={fontSemi}>Reason: </span>{n.rejectionReason}
                        </p>
                      </div>
                    )}
                  </div>
                  <span className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full shrink-0 mt-0.5 ${fontSemi} ${cfg.classes}`}>
                    {cfg.icon}
                    {cfg.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {resolvedARB.length > 0 && (
        <div>
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${fontSemi}`}>ARB</p>
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
            {resolvedARB.map((m) => (
              <div key={m.id} className="flex items-start gap-5 px-6 py-4 border-b border-neutral-800/60 last:border-0">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className={`text-sm text-neutral-100 ${fontSemi}`}>{m.rrTitle}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-500 ${font}`}>{m.rrId}</span>
                  </div>
                  <p className={`text-[11px] text-neutral-500 ${font}`}>{m.meetingDisplayDate} · {m.meetingTime}</p>
                  {m.rejectionReason && (
                    <div className="mt-2 bg-red-950/20 border border-red-900/30 rounded-lg px-3 py-2">
                      <p className={`text-[11px] text-red-400 ${font}`}>
                        <span className={fontSemi}>Reason: </span>{m.rejectionReason}
                      </p>
                    </div>
                  )}
                </div>
                <span className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full shrink-0 mt-0.5 ${fontSemi} ${m.approved ? "bg-green-900/30 text-green-400 border border-green-800/40" : "bg-red-900/30 text-red-400 border border-red-800/40"}`}>
                  {m.approved ? <CheckmarkFilled size={12} /> : <CloseFilled size={12} />}
                  {m.approved ? "Approved" : "Rejected"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function MyApprovalsPage() {
  const { data: myApprovals } = useMyApprovals();
  const databases            = (myApprovals?.databases            ?? []) as OwnedDatabase[];
  const impactNotifications  = (myApprovals?.impactNotifications  ?? []) as ImpactNotification[];
  const arbMeetings          = (myApprovals?.arbMeetings          ?? []) as ARBMeeting[];

  const patchSource = usePatchSourceRequest();
  const patchImpact = usePatchImpactNotification();
  const patchARB    = usePatchARBMeeting();

  const [activeTab, setActiveTab] = useState<TabKey>("owned");
  const [denyTarget, setDenyTarget]             = useState<{ dbPath: string; reqId: string } | null>(null);
  const [rejectImpactTarget, setRejectImpactTarget] = useState<string | null>(null);
  const [rejectARBTarget, setRejectARBTarget]       = useState<string | null>(null);

  // ── Derived counts ──────────────────────────────────────────────────────────
  const pendingSource  = databases.reduce((sum, db) => sum + db.requests.filter((r) => r.status === "pending").length, 0);
  const pendingImpact  = impactNotifications.filter((n) => n.status === "pending").length;
  const pendingARB     = arbMeetings.filter((m) => !m.approved && !m.rejected).length;
  const totalPending   = pendingSource + pendingImpact + pendingARB;
  const totalResolved  =
    databases.reduce((sum, db) => sum + db.requests.filter((r) => r.status !== "pending").length, 0) +
    impactNotifications.filter((n) => n.status !== "pending").length +
    arbMeetings.filter((m) => m.approved || m.rejected).length;

  // ── Actions ─────────────────────────────────────────────────────────────────
  const approveSource = (_dbPath: string, reqId: string) =>
    patchSource.mutate({ id: reqId, status: "approved" });

  const denySource = (_dbPath: string, reqId: string, reason: string) => {
    patchSource.mutate({ id: reqId, status: "denied", denial_reason: reason });
    setDenyTarget(null);
  };

  const approveImpact = (id: string) =>
    patchImpact.mutate({ id, status: "approved" });

  const rejectImpact = (id: string, reason: string) => {
    patchImpact.mutate({ id, status: "rejected", rejection_reason: reason });
    setRejectImpactTarget(null);
  };

  const approveARB = (id: string) =>
    patchARB.mutate({ id, approved: true, rejected: false });

  const rejectARB = (id: string, reason: string) => {
    patchARB.mutate({ id, approved: false, rejected: true, rejection_reason: reason });
    setRejectARBTarget(null);
  };

  const denyRequester = denyTarget
    ? databases.flatMap((db) => db.requests).find((r) => r.id === denyTarget.reqId)?.requestedBy ?? ""
    : "";

  const rejectImpactEmail = rejectImpactTarget
    ? impactNotifications.find((n) => n.id === rejectImpactTarget)?.email ?? ""
    : "";

  const rejectARBTitle = rejectARBTarget
    ? arbMeetings.find((m) => m.id === rejectARBTarget)?.rrTitle ?? ""
    : "";

  return (
    <div className={`flex-1 h-full overflow-y-auto bg-[#000000] px-8 py-8 ${font}`}>
      {/* Header */}
      <div className="mb-6">
        <h1 className={`text-2xl text-neutral-50 ${fontSemi}`}>My Approvals</h1>
        <p className={`text-sm text-neutral-500 mt-1 ${font}`}>Databases you own · review and resolve inbound access requests</p>
      </div>

      {/* Dashboard summary */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-4">
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-1 ${font}`}>Total Pending</p>
          <p className={`text-2xl text-yellow-400 ${fontSemi}`}>{totalPending}</p>
          <p className={`text-[11px] text-neutral-600 mt-0.5 ${font}`}>across all categories</p>
        </div>
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-4">
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-1 ${font}`}>Total Resolved</p>
          <p className={`text-2xl text-green-400 ${fontSemi}`}>{totalResolved}</p>
          <p className={`text-[11px] text-neutral-600 mt-0.5 ${font}`}>approved or rejected</p>
        </div>
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-4">
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-1 ${font}`}>Source Pending</p>
          <p className={`text-2xl ${pendingSource > 0 ? "text-yellow-400" : "text-neutral-500"} ${fontSemi}`}>{pendingSource}</p>
          <p className={`text-[11px] text-neutral-600 mt-0.5 ${font}`}>access requests</p>
        </div>
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-4">
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-1 ${font}`}>Impact / ARB</p>
          <p className={`text-2xl ${(pendingImpact + pendingARB) > 0 ? "text-yellow-400" : "text-neutral-500"} ${fontSemi}`}>{pendingImpact + pendingARB}</p>
          <p className={`text-[11px] text-neutral-600 mt-0.5 ${font}`}>{pendingImpact} impact · {pendingARB} ARB</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-800 rounded-lg p-1 w-fit mb-6">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-1.5 rounded-md text-[12px] transition-colors ${font} ${activeTab === tab.key ? "bg-neutral-700 text-neutral-50" : "text-neutral-500 hover:text-neutral-300"}`}
          >
            {tab.label}
            {tab.key === "pending" && totalPending > 0 && (
              <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-yellow-900/40 text-yellow-400 ${fontSemi}`}>{totalPending}</span>
            )}
            {tab.key === "impact" && pendingImpact > 0 && (
              <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-yellow-900/40 text-yellow-400 ${fontSemi}`}>{pendingImpact}</span>
            )}
            {tab.key === "arb" && pendingARB > 0 && (
              <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-yellow-900/40 text-yellow-400 ${fontSemi}`}>{pendingARB}</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "owned" && <TablesOwned databases={databases} />}
      {activeTab === "impact" && (
        <ImpactApprovalsTab
          notifications={impactNotifications}
          onApprove={approveImpact}
          onRejectClick={setRejectImpactTarget}
        />
      )}
      {activeTab === "arb" && (
        <ARBApprovalTab
          meetings={arbMeetings}
          onApprove={approveARB}
          onRejectClick={setRejectARBTarget}
        />
      )}
      {activeTab === "pending" && (
        <ApprovalsPending
          databases={databases}
          impactNotifications={impactNotifications}
          arbMeetings={arbMeetings}
          onApproveSource={approveSource}
          onDenySourceClick={(dbPath, reqId) => setDenyTarget({ dbPath, reqId })}
          onApproveImpact={approveImpact}
          onRejectImpactClick={setRejectImpactTarget}
          onApproveARB={approveARB}
          onRejectARBClick={setRejectARBTarget}
        />
      )}
      {activeTab === "given" && (
        <ApprovalsGiven
          databases={databases}
          impactNotifications={impactNotifications}
          arbMeetings={arbMeetings}
        />
      )}

      {/* Modals */}
      {denyTarget && (
        <ReasonModal
          title="Deny Access Request"
          subtitle={`Provide a reason for denying ${denyRequester}`}
          actionLabel="Deny Access"
          onConfirm={(reason) => denySource(denyTarget.dbPath, denyTarget.reqId, reason)}
          onClose={() => setDenyTarget(null)}
        />
      )}
      {rejectImpactTarget && (
        <ReasonModal
          title="Reject Impact Approval"
          subtitle={`Provide a reason for rejecting ${rejectImpactEmail}`}
          actionLabel="Reject"
          onConfirm={(reason) => rejectImpact(rejectImpactTarget, reason)}
          onClose={() => setRejectImpactTarget(null)}
        />
      )}
      {rejectARBTarget && (
        <ReasonModal
          title="Reject ARB Review"
          subtitle={`Provide a reason for rejecting "${rejectARBTitle}"`}
          actionLabel="Reject ARB"
          onConfirm={(reason) => rejectARB(rejectARBTarget, reason)}
          onClose={() => setRejectARBTarget(null)}
        />
      )}
    </div>
  );
}
