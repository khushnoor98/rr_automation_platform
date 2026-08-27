// RRApprovalPage.tsx
// Main post-submit approval tracking page (Developer / PDM POV).
//
// Layout:
//   [Left]  ApprovalSummaryPanel  — status ring, stage timeline, submission summary
//   [Right] ApprovalChatBox       — live chat thread + reply input
//
// Top bar: title + ApprovalStatusBar — clickable stage badges that cycle status (demo)
//
// All state lives here and is passed down. Each sub-component is SRP-focused.

import { useState, useCallback } from "react";
import type { RRSubmissionData } from "../../types/rrTypes";
import { STAGES, REVISION_MESSAGES } from "./RRApprovalTypes";
import type { ApprovalStatus, ChatMessage } from "./RRApprovalTypes";
import { ApprovalStatusBar, cycleStatus } from "./ApprovalStatusBar";
import { ApprovalChatBox } from "./ApprovalChatBox";
import { font, fontSemi } from "../../styles/tokens";
import { nowTime } from "../../../lib/helpers";

// ── Initial state builders ────────────────────────────────────────────────────

function buildInitialStatuses(): Record<string, ApprovalStatus> {
  return Object.fromEntries(
    STAGES.map((s, i) => [s.id, i === 0 ? "reviewing" : "pending"])
  ) as Record<string, ApprovalStatus>;
}

function buildInitialMessages(): ChatMessage[] {
  return [
    {
      id: crypto.randomUUID(),
      from: "team",
      stageId: "rr-team",
      text: "Your RR task has been received and is now under review. We'll notify you of any issues or approval shortly.",
      timestamp: nowTime(),
    },
  ];
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface RRApprovalPageProps {
  data: RRSubmissionData;
  onRevise: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RRApprovalPage({ data, onRevise }: RRApprovalPageProps) {
  const [statuses, setStatuses] = useState<Record<string, ApprovalStatus>>(
    buildInitialStatuses
  );
  const [messages, setMessages] = useState<ChatMessage[]>(buildInitialMessages);

  // ── Cycle a stage's status via the demo status bar ────────────────────────
  const handleCycleStage = useCallback((id: string) => {
    setStatuses((prev) => {
      const next = cycleStatus(prev[id]);
      const updated = { ...prev, [id]: next };

      // Side-effect: inject a chat message on meaningful status transitions
      if (next === "revise") {
        setMessages((m) => [
          ...m,
          {
            id: crypto.randomUUID(),
            from: "team",
            stageId: id,
            text: REVISION_MESSAGES[id],
            timestamp: nowTime(),
          },
        ]);
      }

      if (next === "approved") {
        const stage = STAGES.find((s) => s.id === id);
        setMessages((m) => [
          ...m,
          {
            id: crypto.randomUUID(),
            from: "team",
            stageId: id,
            text: `✓ ${stage?.team} has approved your submission.`,
            timestamp: nowTime(),
          },
        ]);

        // Auto-advance next pending stage → reviewing
        const stageIdx = STAGES.findIndex((s) => s.id === id);
        const nextStage = STAGES[stageIdx + 1];
        if (nextStage && updated[nextStage.id] === "pending") {
          updated[nextStage.id] = "reviewing";
          setMessages((m) => [
            ...m,
            {
              id: crypto.randomUUID(),
              from: "team",
              stageId: nextStage.id,
              text: `${nextStage.team} has picked up your RR for review.`,
              timestamp: nowTime(),
            },
          ]);
        }
      }

      return updated;
    });
  }, []);

  // ── Developer sends a reply ───────────────────────────────────────────────
  const handleSendMessage = useCallback(
    (text: string) => {
      const activeStage =
        STAGES.find((s) => statuses[s.id] === "reviewing") ?? STAGES[0];
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          from: "you",
          stageId: activeStage.id,
          text,
          timestamp: nowTime(),
        },
      ]);
    },
    [statuses]
  );

  // ── Derived state ─────────────────────────────────────────────────────────
  const allApproved = STAGES.every((s) => statuses[s.id] === "approved");
  const anyRevise = STAGES.some((s) => statuses[s.id] === "revise");
  const activeStage = STAGES.find((s) => statuses[s.id] === "reviewing");

  return (
    <div className="flex-1 h-full overflow-hidden bg-[#000000] flex flex-col">
      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div className="shrink-0 border-b border-neutral-800 bg-neutral-950/80 px-6 py-3 flex items-center justify-between gap-4">
        {/* Left: title + active stage label */}
        <div className="flex items-center gap-3 min-w-0">
          <div>
            <p className={`text-neutral-100 text-sm font-semibold ${fontSemi}`}>
              RR Approval Tracker
            </p>
            <p className={`text-neutral-600 text-[11px] mt-0.5 ${font}`}>
              {allApproved
                ? "All stages complete"
                : anyRevise
                ? "Revision required — check chat"
                : activeStage
                ? `Waiting for ${activeStage.team}`
                : "Submission received"}
            </p>
          </div>
        </div>

        {/* Right: stage status toggles */}
        <ApprovalStatusBar
          stages={STAGES}
          statuses={statuses}
          onCycleStage={handleCycleStage}
        />
      </div>

      {/* ── Demo hint ────────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-neutral-900/40 border-b border-neutral-800/60 px-6 py-1.5">
        <p className={`text-[10px] text-neutral-700 ${font}`}>
          Demo: click any stage badge in the top-right to cycle its status (pending → reviewing → approved → revise)
        </p>
      </div>

      {/* ── Body: chat only ──────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        <ApprovalChatBox
          messages={messages}
          statuses={statuses}
          onSendMessage={handleSendMessage}
          onRevise={onRevise}
          anyRevise={anyRevise}
        />
      </div>
    </div>
  );
}
