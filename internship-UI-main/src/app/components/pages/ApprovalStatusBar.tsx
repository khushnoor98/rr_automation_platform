// ApprovalStatusBar.tsx
// Top-right demo control strip: one badge per stage.
// Clicking a badge cycles its status: pending → reviewing → approved → revise → pending
// The parent (RRApprovalPage) owns state and passes it down via props.

import { CheckmarkFilled, WarningFilled, Time, CircleDash } from "@carbon/icons-react";
import type { ApprovalStage, ApprovalStatus } from "./RRApprovalTypes";
import { font, fontSemi } from "../../styles/tokens";

// ── Status cycle helper (exported so the parent can reuse it) ────────────────

const STATUS_CYCLE: ApprovalStatus[] = ["pending", "reviewing", "approved", "revise"];

export function cycleStatus(current: ApprovalStatus): ApprovalStatus {
  const idx = STATUS_CYCLE.indexOf(current);
  return STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
}

// ── Status visual config ─────────────────────────────────────────────────────

interface StatusConfig {
  label: string;
  icon: React.ReactNode;
  pill: string; // Tailwind classes for the pill
}

function getStatusConfig(status: ApprovalStatus): StatusConfig {
  switch (status) {
    case "pending":
      return {
        label: "Pending",
        icon: <CircleDash size={10} />,
        pill: "bg-neutral-800 border-neutral-700 text-neutral-500",
      };
    case "reviewing":
      return {
        label: "Reviewing",
        icon: <Time size={10} />,
        pill: "bg-blue-950/60 border-blue-700/60 text-blue-300",
      };
    case "approved":
      return {
        label: "Approved",
        icon: <CheckmarkFilled size={10} />,
        pill: "bg-green-950/60 border-green-700/60 text-green-300",
      };
    case "revise":
      return {
        label: "Revise",
        icon: <WarningFilled size={10} />,
        pill: "bg-amber-950/60 border-amber-700/60 text-amber-300",
      };
  }
}

// ── Component ────────────────────────────────────────────────────────────────

interface ApprovalStatusBarProps {
  stages: ApprovalStage[];
  statuses: Record<string, ApprovalStatus>;
  onCycleStage: (id: string) => void;
  /** Only this stage's badge is interactive. Omit to make all badges read-only. */
  activeStageId?: string;
}

export function ApprovalStatusBar({
  stages,
  statuses,
  onCycleStage,
  activeStageId,
}: ApprovalStatusBarProps) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap justify-end">
      {stages.map((stage, idx) => {
        const status = statuses[stage.id];
        const cfg = getStatusConfig(status);
        const interactive = activeStageId === stage.id;

        return (
          <button
            key={stage.id}
            type="button"
            onClick={interactive ? () => onCycleStage(stage.id) : undefined}
            disabled={!interactive}
            title={interactive ? `Click to cycle ${stage.team} status` : stage.team}
            className={`
              flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px]
              ${interactive ? "transition-all duration-200 hover:opacity-80 active:scale-95 cursor-pointer" : "cursor-default opacity-80"}
              ${cfg.pill} ${font}
            `}
          >
            {/* Stage index dot */}
            <span
              className={`
                w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0
                text-[8px] font-bold ${fontSemi}
                ${stage.color}
              `}
            >
              {idx + 1}
            </span>

            <span className="hidden sm:inline">{stage.team}</span>

            {/* Status icon + label */}
            <span className="flex items-center gap-0.5">
              {cfg.icon}
              <span className="hidden md:inline">{cfg.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
