// ApprovalSummaryPanel.tsx
// Left panel of the RR Approval screen.
// Shows: animated status ring, stage timeline, submission summary, revise CTA.
// Purely presentational — receives all state as props.

import {
  CheckmarkFilled,
  WarningFilled,
  DocumentSentiment,
  Renew,
  Time,
  CircleDash,
} from "@carbon/icons-react";
import { STAGES } from "./RRApprovalTypes";
import type { ApprovalStage, ApprovalStatus } from "./RRApprovalTypes";
import { font, fontSemi } from "../../styles/tokens";

/** Minimal submission data shape accepted by ApprovalSummaryPanel.
 *  RRSubmissionData satisfies this interface, as does the lightweight
 *  shape produced by DocumentApprovalPage (OCP / LSP). */
export interface SubmissionSummaryData {
  taskType: string;
  title: string;
  areaPath?: string;
  iteration?: string;
}

// ── Pulsing dot for "reviewing" state ─────────────────────────────────────────

function PulsingDot() {
  return (
    <span className="relative flex h-1.5 w-1.5 shrink-0">
      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-500" />
    </span>
  );
}

// ── Per-stage status icon ─────────────────────────────────────────────────────

function StageStatusIcon({ status }: { status: ApprovalStatus }) {
  switch (status) {
    case "pending":
      return <CircleDash size={14} className="text-neutral-600" />;
    case "reviewing":
      return <Time size={14} className="text-blue-400" />;
    case "approved":
      return <CheckmarkFilled size={14} className="text-green-400" />;
    case "revise":
      return <WarningFilled size={14} className="text-amber-400" />;
  }
}

// ── Stage timeline row ────────────────────────────────────────────────────────

function StageRow({
  team,
  initials,
  color,
  status,
  isLast,
}: {
  team: string;
  initials: string;
  color: string;
  status: ApprovalStatus;
  isLast: boolean;
}) {
  const isReviewing = status === "reviewing";
  const isApproved = status === "approved";
  const isRevise = status === "revise";
  const isPending = status === "pending";

  const rowBorder = isRevise
    ? "border-amber-800/40 bg-amber-950/10"
    : isApproved
    ? "border-green-800/30 bg-green-950/10"
    : isReviewing
    ? "border-blue-700/40 bg-blue-950/15"
    : "border-neutral-800 bg-neutral-900/30";

  const statusLabel = {
    pending: "Waiting",
    reviewing: "Under review",
    approved: "Approved",
    revise: "Revision requested",
  }[status];

  const statusColor = {
    pending: "text-neutral-600",
    reviewing: "text-blue-400",
    approved: "text-green-400",
    revise: "text-amber-400",
  }[status];

  return (
    <div className="flex items-stretch gap-3">
      {/* Connector line */}
      <div className="flex flex-col items-center w-8 shrink-0">
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] ${fontSemi} ${color} shrink-0`}
        >
          {initials}
        </div>
        {!isLast && <div className="w-px flex-1 mt-1 bg-neutral-800 min-h-[16px]" />}
      </div>

      {/* Card */}
      <div className={`flex-1 mb-2 rounded-lg border px-3 py-2.5 transition-all duration-300 ${rowBorder}`}>
        <div className="flex items-center justify-between gap-2">
          <p className={`text-sm text-neutral-100 ${fontSemi}`}>{team}</p>
          <StageStatusIcon status={status} />
        </div>
        <p className={`mt-0.5 text-[11px] ${statusColor} flex items-center gap-1.5 ${font}`}>
          {isReviewing && <PulsingDot />}
          {statusLabel}
        </p>
      </div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

interface ApprovalSummaryPanelProps {
  data: SubmissionSummaryData;
  statuses: Record<string, ApprovalStatus>;
  allApproved: boolean;
  anyRevise: boolean;
  onRevise: () => void;
  /** Override which stages to display. Defaults to the global STAGES constant. */
  stages?: ApprovalStage[];
}

export function ApprovalSummaryPanel({
  data,
  statuses,
  allApproved,
  anyRevise,
  onRevise,
  stages: stagesProp,
}: ApprovalSummaryPanelProps) {
  const stages = stagesProp ?? STAGES;
  const approvedCount = stages.filter((s) => statuses[s.id] === "approved").length;
  const progressPct = allApproved
    ? 100
    : Math.round((approvedCount / stages.length) * 100);

  const taskTypeLabel: Record<string, string> = {
    "minor-rr": "Minor RR",
    "bug-fix": "Bug Fix",
    "normal-rr": "Normal RR",
    "": "—",
  };

  return (
    <div className="w-72 shrink-0 border-r border-neutral-800 flex flex-col bg-neutral-950/60 overflow-y-auto">
      {/* ── Status ring ──────────────────────────────────────────────────── */}
      <div className="flex flex-col items-center pt-8 pb-6 px-6 gap-4 border-b border-neutral-800">
        <div className="relative flex items-center justify-center">
          <div
            className={`w-20 h-20 rounded-full border-4 flex items-center justify-center transition-all duration-700 ${
              allApproved
                ? "border-green-500 bg-green-950/30"
                : anyRevise
                ? "border-amber-500 bg-amber-950/20"
                : "border-blue-600 bg-blue-950/20"
            }`}
          >
            {allApproved ? (
              <CheckmarkFilled size={32} className="text-green-400" />
            ) : anyRevise ? (
              <WarningFilled size={32} className="text-amber-400" />
            ) : (
              <DocumentSentiment size={28} className="text-blue-400" />
            )}
          </div>
          {!allApproved && !anyRevise && (
            <div className="absolute inset-0 rounded-full border-4 border-blue-500/25 animate-ping" />
          )}
        </div>

        <div className="text-center">
          <p className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>
            {allApproved
              ? "Task Approved"
              : anyRevise
              ? "Revision Required"
              : "Under Review"}
          </p>
          <p className={`text-neutral-500 text-[12px] mt-1 leading-relaxed ${font}`}>
            {allApproved
              ? "Approved by all teams — ready for scheduling."
              : anyRevise
              ? "Review the feedback in chat and resubmit."
              : "Awaiting team approvals sequentially."}
          </p>
        </div>

        {/* Progress bar */}
        <div className="w-full">
          <div className="flex items-center justify-between mb-1">
            <span className={`text-[10px] text-neutral-600 ${font}`}>Approval progress</span>
            <span
              className={`text-[10px] ${anyRevise ? "text-amber-400" : "text-neutral-400"} ${font}`}
            >
              {progressPct}%
            </span>
          </div>
          <div className="w-full h-1 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ${
                allApproved
                  ? "bg-green-500"
                  : anyRevise
                  ? "bg-amber-500"
                  : "bg-blue-500"
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* ── Stage timeline ────────────────────────────────────────────────── */}
      <div className="px-4 pt-5 pb-2">
        <p className={`text-[10px] text-neutral-600 uppercase tracking-wider mb-3 ${font}`}>
          Approval stages
        </p>
        {stages.map((stage, idx) => (
          <StageRow
            key={stage.id}
            team={stage.team}
            initials={stage.initials}
            color={stage.color}
            status={statuses[stage.id]}
            isLast={idx === stages.length - 1}
          />
        ))}
      </div>

      {/* ── Submission summary ────────────────────────────────────────────── */}
      <div className="mx-4 mb-4 border border-neutral-800 rounded-xl overflow-hidden">
        <div className="px-3 py-2.5 border-b border-neutral-800 bg-neutral-900/50">
          <p className={`text-[10px] text-neutral-500 uppercase tracking-wider ${font}`}>
            Submission summary
          </p>
        </div>
        <div className="px-3 py-3 flex flex-col gap-2">
          {[
            { label: "Type",      value: taskTypeLabel[data.taskType] || "—" },
            { label: "Title",     value: data.title || "—" },
            { label: "Area Path", value: data.areaPath || "—" },
            { label: "Iteration", value: data.iteration || "—" },
          ].map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-3">
              <span className={`text-[10px] text-neutral-600 shrink-0 ${font}`}>{row.label}</span>
              <span className={`text-[11px] text-neutral-300 text-right truncate max-w-[130px] ${font}`}>
                {row.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Revise CTA ───────────────────────────────────────────────────── */}
      {anyRevise && (
        <div className="px-4 pb-6">
          <button
            type="button"
            onClick={onRevise}
            className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm text-white bg-blue-600 hover:bg-blue-500 transition-colors ${font}`}
          >
            <Renew size={14} />
            Revise and Resubmit
          </button>
        </div>
      )}
    </div>
  );
}
