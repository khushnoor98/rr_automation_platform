// DocumentApprovalPage.tsx
//
// Generic approval tracking page for RR Document and Minor RR submissions.
// Reuses the same approval UI as RRApprovalPage but accepts a configurable
// set of stages — enabling the RR Form flow (all 3 stages) vs the Document
// flow (RR Team only) without duplicating logic.
//
// Design principles observed:
//  - OCP: open for extension via `stages` prop; closed to modification for new flows
//  - LSP: drop-in replacement for RRApprovalPage when stages === STAGES
//  - SoC: state management here; presentation delegated to sub-components

import { useState, useCallback, useEffect, useRef } from "react";
import { ApprovalStatusBar, cycleStatus } from "./ApprovalStatusBar";
import { ApprovalChatBox } from "./ApprovalChatBox";
import { REVISION_MESSAGES, topsInfoFilled } from "./RRApprovalTypes";
import type { ApprovalStage, ApprovalStatus, ChatMessage, TopsDeploymentInfo } from "./RRApprovalTypes";
import { font, fontSemi } from "../../styles/tokens";
import { nowTime } from "../../../lib/helpers";
import { useChatMessages, useSendMessage, useApprovalStages, usePatchStage, stageStatusToApproval } from "../../../hooks/useApprovals";
import { useTopsInfo, useUpdateTopsInfo } from "../../../hooks/useTopsInfo";

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildInitialStatuses(stages: ApprovalStage[]): Record<string, ApprovalStatus> {
  return Object.fromEntries(
    stages.map((s, i) => [s.id, i === 0 ? "reviewing" : "pending"])
  ) as Record<string, ApprovalStatus>;
}

function buildInitialMessages(stages: ApprovalStage[]): ChatMessage[] {
  return [
    {
      id: crypto.randomUUID(),
      from: "team",
      stageId: stages[0].id,
      text: `Your ${stages[0].team} task has been received and is now under review. We'll notify you of any issues or approval shortly.`,
      timestamp: nowTime(),
    },
  ];
}

// ── Submission summary shape (document pages don't have full RRSubmissionData) ─

export interface DocumentSubmissionSummary {
  /** Human-readable document type label, e.g. "Normal RR" or "Minor RR" */
  documentType: string;
  /** Display title for the submission */
  title?: string;
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface DocumentApprovalPageProps {
  stages: ApprovalStage[];
  summary: DocumentSubmissionSummary;
  onRevise: () => void;
  rrId?: string;
  /** The stage id the current user is allowed to action. Omit for read-only (developer view). */
  activeStageId?: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

const EMPTY_TOPS_INFO: TopsDeploymentInfo = {
  crNumber: "", crExecutor: "", crPresentationDate: "", plannedDeployment: "",
};

export function DocumentApprovalPage({
  stages,
  summary,
  onRevise,
  rrId,
  activeStageId,
}: DocumentApprovalPageProps) {
  const hasTops = stages.some((s) => s.id === "tops");

  // Backend hooks (only active when rrId is provided)
  const { data: serverStages }  = useApprovalStages(rrId ?? "");
  const { data: serverMessages } = useChatMessages(rrId ?? "");
  const { data: serverTopsInfo } = useTopsInfo(rrId ?? "");
  const patchStage        = usePatchStage();
  const sendMessage       = useSendMessage();
  const updateTopsInfo    = useUpdateTopsInfo();

  const [statuses, setStatuses] = useState<Record<string, ApprovalStatus>>(() =>
    buildInitialStatuses(stages)
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    buildInitialMessages(stages)
  );
  const [topsInfo, setTopsInfo] = useState<TopsDeploymentInfo>(EMPTY_TOPS_INFO);
  const [topsApproveBlocked, setTopsApproveBlocked] = useState(false);

  // Merge server state into local state on first load
  useEffect(() => {
    if (!serverStages?.length) return;
    setStatuses(
      Object.fromEntries(serverStages.map((s) => [s.stage_id, stageStatusToApproval(s.status)]))
    );
  }, [serverStages]);

  useEffect(() => {
    if (!serverMessages?.length) return;
    setMessages(serverMessages);
  }, [serverMessages]);

  useEffect(() => {
    if (!serverTopsInfo) return;
    setTopsInfo({
      crNumber:           serverTopsInfo.cr_number,
      crExecutor:         serverTopsInfo.cr_executor,
      crPresentationDate: serverTopsInfo.cr_presentation_date,
      plannedDeployment:  serverTopsInfo.planned_deployment,
    });
  }, [serverTopsInfo]);

  // ── Handle TOPs field changes after approval (inject automated messages) ──
  const handleTopsInfoChange = useCallback(
    (field: keyof TopsDeploymentInfo, newVal: string) => {
      setTopsInfo((prev) => {
        const oldVal = prev[field];
        if (oldVal === newVal) return prev;
        const label: Record<keyof TopsDeploymentInfo, string> = {
          crNumber: "CR Number",
          crExecutor: "CR Executor",
          crPresentationDate: "CR Presentation Date",
          plannedDeployment: "Planned Deployment",
        };
        if (statuses["tops"] === "approved" && oldVal) {
          const msgText = `[Automated] ${label[field]} has been changed from "${oldVal}" to "${newVal}"`;
          if (rrId) {
            sendMessage.mutate({ rrId, stageId: "tops", fromRole: "team", text: msgText });
          } else {
            setMessages((m) => [...m, { id: crypto.randomUUID(), from: "team", stageId: "tops", text: msgText, timestamp: nowTime() }]);
          }
        }
        if (rrId) {
          const serverKey: Record<keyof TopsDeploymentInfo, string> = {
            crNumber: "cr_number", crExecutor: "cr_executor",
            crPresentationDate: "cr_presentation_date", plannedDeployment: "planned_deployment",
          };
          updateTopsInfo.mutate({ rrId, [serverKey[field]]: newVal });
        }
        return { ...prev, [field]: newVal };
      });
    },
    [statuses, rrId]
  );

  // Send the "task received" greeting to backend once, on first mount with an empty message list
  const sentInitialRef = useRef(false);
  useEffect(() => {
    if (!rrId || sentInitialRef.current || serverMessages === undefined) return;
    if (serverMessages.length === 0) {
      sentInitialRef.current = true;
      sendMessage.mutate({
        rrId,
        stageId: stages[0].id,
        fromRole: "team",
        text: `Your ${stages[0].team} task has been received and is now under review. We'll notify you of any issues or approval shortly.`,
      });
    }
  }, [rrId, serverMessages]);

  // ── Cycle a stage's status (demo control) ─────────────────────────────────
  const handleCycleStage = useCallback(
    (id: string) => {
      const next = cycleStatus(statuses[id]);

      // Guard: TOPs cannot move to "approved" until all 4 fields are filled
      if (id === "tops" && next === "approved" && !topsInfoFilled(topsInfo)) {
        setTopsApproveBlocked(true);
        setTimeout(() => setTopsApproveBlocked(false), 2500);
        return;
      }

      // Persist stage update to backend
      if (rrId) patchStage.mutate({ rrId, stageId: id, status: next });

      // Automated messages
      if (next === "revise") {
        const text = REVISION_MESSAGES[id] ?? "Please review the feedback and resubmit.";
        if (rrId) sendMessage.mutate({ rrId, stageId: id, fromRole: "team", text });
        else setMessages((m) => [...m, { id: crypto.randomUUID(), from: "team", stageId: id, text, timestamp: nowTime() }]);
      }

      if (next === "approved") {
        const stage = stages.find((s) => s.id === id);
        const approvedText = `✓ ${stage?.team} has approved your submission.`;
        if (rrId) sendMessage.mutate({ rrId, stageId: id, fromRole: "team", text: approvedText });
        else setMessages((m) => [...m, { id: crypto.randomUUID(), from: "team", stageId: id, text: approvedText, timestamp: nowTime() }]);

        // Auto-advance next pending stage → reviewing (persist both stage + message)
        const nextStage = stages[stages.findIndex((s) => s.id === id) + 1];
        if (nextStage && statuses[nextStage.id] === "pending") {
          if (rrId) {
            patchStage.mutate({ rrId, stageId: nextStage.id, status: "reviewing" });
            sendMessage.mutate({ rrId, stageId: nextStage.id, fromRole: "team", text: `${nextStage.team} has picked up your RR for review.` });
          } else {
            setMessages((m) => [...m, { id: crypto.randomUUID(), from: "team", stageId: nextStage.id, text: `${nextStage.team} has picked up your RR for review.`, timestamp: nowTime() }]);
          }
        }
      }

      // Update local state (server state will sync via useEffect after invalidation)
      setStatuses((prev) => {
        const updated = { ...prev, [id]: next };
        const nextStage = next === "approved" ? stages[stages.findIndex((s) => s.id === id) + 1] : undefined;
        if (nextStage && prev[nextStage.id] === "pending") updated[nextStage.id] = "reviewing";
        return updated;
      });
    },
    [stages, topsInfo, statuses, rrId, patchStage, sendMessage]
  );

  // ── Developer sends a reply ───────────────────────────────────────────────
  const handleSendMessage = useCallback(
    (text: string) => {
      const activeStage = stages.find((s) => statuses[s.id] === "reviewing") ?? stages[0];
      if (rrId) {
        sendMessage.mutate({ rrId, stageId: activeStage.id, fromRole: "you", text });
      } else {
        setMessages((m) => [...m, { id: crypto.randomUUID(), from: "you", stageId: activeStage.id, text, timestamp: nowTime() }]);
      }
    },
    [stages, statuses, rrId, sendMessage]
  );

  // ── Derived state ─────────────────────────────────────────────────────────
  const allApproved = stages.every((s) => statuses[s.id] === "approved");
  const anyRevise = stages.some((s) => statuses[s.id] === "revise");
  const activeStage = stages.find((s) => statuses[s.id] === "reviewing");

  return (
    <div className="flex-1 h-full overflow-hidden bg-[#000000] flex flex-col">
      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      <div className="shrink-0 border-b border-neutral-800 bg-neutral-950/80 px-6 py-3 flex items-center justify-between gap-4">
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

        <ApprovalStatusBar
          stages={stages}
          statuses={statuses}
          onCycleStage={handleCycleStage}
          activeStageId={activeStageId}
        />
      </div>

      {/* ── Demo hint ────────────────────────────────────────────────────── */}
      <div className="shrink-0 bg-neutral-900/40 border-b border-neutral-800/60 px-6 py-1.5">
        <p className={`text-[10px] text-neutral-700 ${font}`}>
          Demo: click any stage badge to cycle its status · TOPs approval requires all 4 CR fields to be filled first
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
          stages={stages}
          topsInfo={hasTops ? topsInfo : undefined}
          onTopsInfoChange={hasTops ? handleTopsInfoChange : undefined}
          topsApproveBlocked={topsApproveBlocked}
        />
      </div>
    </div>
  );
}
