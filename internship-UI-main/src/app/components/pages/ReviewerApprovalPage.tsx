// ReviewerApprovalPage.tsx
// Post-submit approval page from the RR team reviewer's perspective.
// Replaces DocumentApprovalPage when the RR form/document is viewed in reviewer mode.
// The reviewer (you) can type comments, then approve, request revision, or reject.

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Send,
  CheckmarkFilled,
  WarningFilled,
  CloseOutline,
  Renew,
  DocumentSentiment,
  Time,
} from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { nowTime, humanize } from "../../../lib/helpers";
import type { TopsDeploymentInfo } from "./RRApprovalTypes";
import { usePatchStage, useSendMessage, useChatMessages, useApprovalStages, stageStatusToApproval } from "../../../hooks/useApprovals";
import { useRR } from "../../../hooks/useRRs";
import { PreviousRoundPanel } from "./PreviousRoundPanel";
import { useTopsInfo, useUpdateTopsInfo } from "../../../hooks/useTopsInfo";
import { previousRound, snapshotOf } from "./RevisionTypes";
import { STAGES } from "./RRApprovalTypes";
import type { ChatMessage } from "./RRApprovalTypes";

// ── Types ─────────────────────────────────────────────────────────────────────

type ReviewDecision = "pending" | "approved" | "revision" | "rejected";

interface ReviewMessage {
  id: string | number;
  from: "developer" | "reviewer";
  text: string;
  timestamp: string;
}


// ── TOPs CR fields card ───────────────────────────────────────────────────────

const TOPS_FIELDS: { key: keyof TopsDeploymentInfo; label: string; type: string }[] = [
  { key: "crNumber",           label: "CR Number",            type: "text" },
  { key: "crExecutor",         label: "CR Executor",          type: "text" },
  { key: "crPresentationDate", label: "CR Presentation Date", type: "date" },
  { key: "plannedDeployment",  label: "Planned Deployment",   type: "date" },
];

function TopsFieldsCard({
  draft,
  saved,
  onChange,
  onSave,
}: {
  draft: TopsDeploymentInfo;
  saved: TopsDeploymentInfo;
  onChange: (field: keyof TopsDeploymentInfo, val: string) => void;
  onSave: () => void;
}) {
  const isDirty = TOPS_FIELDS.some(({ key }) => draft[key] !== saved[key]);

  return (
    <div className="rounded-xl border border-neutral-700 bg-neutral-900/60 p-4">
      <div className="flex items-center gap-2 mb-3">
        <p className={`text-[12px] text-neutral-200 ${fontSemi}`}>TOPs Deployment Details</p>
        <span className={`ml-auto text-[10px] px-2 py-0.5 rounded-full bg-green-900/40 text-green-400 border border-green-800/40 ${font}`}>
          Approved
        </span>
      </div>
      <div className="flex flex-col gap-2">
        {TOPS_FIELDS.map(({ key, label, type }) => (
          <div key={key} className="flex flex-col gap-0.5">
            <label className={`text-[10px] text-neutral-500 ${font}`}>{label}</label>
            <input
              type={type}
              value={draft[key]}
              onChange={(e) => onChange(key, e.target.value)}
              className={`w-full bg-neutral-800 border rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-50 outline-none transition-colors ${font} ${
                draft[key] !== saved[key] ? "border-blue-700 focus:border-blue-500" : "border-neutral-700 focus:border-neutral-500"
              }`}
            />
          </div>
        ))}
      </div>
      {isDirty && (
        <button
          type="button"
          onClick={onSave}
          className={`mt-3 w-full py-2 rounded-lg text-[12px] text-white bg-blue-600 hover:bg-blue-500 transition-colors ${fontSemi}`}
        >
          Save changes
        </button>
      )}
      {!isDirty && (
        <p className={`mt-2.5 text-[10px] text-neutral-600 ${font}`}>
          Edit any field and click Save — changes are recorded as automated messages.
        </p>
      )}
    </div>
  );
}

// ── Reviewer chat right panel ─────────────────────────────────────────────────

interface ReviewerChatBoxProps {
  messages: ReviewMessage[];
  decision: ReviewDecision;
  flagCount: number;
  onSend: (text: string) => void;
  onDecide: (d: ReviewDecision) => void;
  onRevise: () => void;
  topsDraft?: TopsDeploymentInfo;
  topsSaved?: TopsDeploymentInfo;
  onTopsInfoChange?: (field: keyof TopsDeploymentInfo, val: string) => void;
  onTopsSave?: () => void;
}

function ReviewerChatBox({
  messages,
  decision,
  flagCount,
  onSend,
  onDecide,
  onRevise,
  topsDraft,
  topsSaved,
  onTopsInfoChange,
  onTopsSave,
}: ReviewerChatBoxProps) {
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleSend() {
    const t = draft.trim();
    if (!t) return;
    onSend(t);
    setDraft("");
  }

  function handleKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-5 py-3.5 border-b border-neutral-800 bg-neutral-950/40">
        <p className={`text-neutral-100 text-sm font-semibold ${fontSemi}`}>Review Chat</p>
        <p className={`text-neutral-600 text-[11px] mt-0.5 ${font}`}>
          {decision === "pending"
            ? `Messages with the developer · ${flagCount} field${flagCount !== 1 ? "s" : ""} flagged`
            : decision === "approved"
            ? "Decision submitted — RR approved"
            : decision === "revision"
            ? "Decision submitted — revision requested"
            : "Decision submitted — RR rejected"}
        </p>
      </div>

      {/* Decision banner */}
      {decision === "approved" && (
        <div className="shrink-0 mx-4 mt-3 flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-green-950/30 border border-green-700/40">
          <CheckmarkFilled size={14} className="text-green-400 shrink-0" />
          <p className={`text-[12px] text-green-300 ${font}`}>
            You approved this RR — the developer has been notified.
          </p>
        </div>
      )}
      {decision === "revision" && (
        <div className="shrink-0 mx-4 mt-3 flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-amber-950/30 border border-amber-700/40">
          <WarningFilled size={14} className="text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className={`text-[12px] text-amber-200 font-semibold ${fontSemi}`}>Revision requested</p>
            <p className={`text-[11px] text-amber-400/80 mt-0.5 ${font}`}>
              The developer will need to address your comments and resubmit.
            </p>
          </div>
          <button
            type="button"
            onClick={onRevise}
            className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] bg-amber-700/40 hover:bg-amber-700/60 border border-amber-600/40 text-amber-200 transition-colors ${font}`}
          >
            <Renew size={11} />
            Back to form
          </button>
        </div>
      )}
      {decision === "rejected" && (
        <div className="shrink-0 mx-4 mt-3 flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-red-950/30 border border-red-700/40">
          <CloseOutline size={14} className="text-red-400 shrink-0" />
          <p className={`text-[12px] text-red-300 ${font}`}>
            This RR has been rejected. The developer has been notified.
          </p>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3">
        {messages.map((msg) =>
          msg.from === "reviewer" ? (
            <div key={msg.id} className="flex flex-col items-end gap-0.5">
              <div className="flex items-end gap-2">
                <div className={`max-w-[240px] px-3 py-2 rounded-2xl rounded-br-sm bg-blue-600 text-white text-[12px] leading-relaxed ${font}`}>
                  {msg.text}
                </div>
              </div>
              <span className={`text-[10px] text-neutral-700 mr-1 ${font}`}>{msg.timestamp}</span>
            </div>
          ) : (
            <div key={msg.id} className="flex flex-col items-start gap-0.5">
              <div className="flex items-end gap-2">
                <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 bg-neutral-700 text-neutral-300 text-[9px] font-semibold mb-0.5">
                  DE
                </div>
                <div className={`max-w-[240px] px-3 py-2 rounded-2xl rounded-bl-sm bg-neutral-800 border border-neutral-700/50 text-neutral-200 text-[12px] leading-relaxed ${font}`}>
                  <span className={`block text-[10px] text-neutral-500 mb-0.5 ${font}`}>Developer</span>
                  {msg.text}
                </div>
              </div>
              <span className={`text-[10px] text-neutral-700 ml-8 ${font}`}>{msg.timestamp}</span>
            </div>
          )
        )}
        {/* TOPs deployment fields — always available to TOPs, saved to the RR */}
        {topsDraft && topsSaved && onTopsInfoChange && onTopsSave && (
          <TopsFieldsCard
            draft={topsDraft}
            saved={topsSaved}
            onChange={onTopsInfoChange}
            onSave={onTopsSave}
          />
        )}
        <div ref={bottomRef} />
      </div>

      {/* Action buttons + input */}
      {decision === "pending" && (
        <>
          {/* Decision action buttons */}
          <div className="shrink-0 border-t border-neutral-800 px-4 pt-3 pb-2 flex items-center gap-2">
            <span className={`text-[10px] text-neutral-600 shrink-0 ${font}`}>Decision:</span>
            <button
              type="button"
              onClick={() => onDecide("approved")}
              disabled={flagCount > 0}
              title={flagCount > 0 ? "Fields are flagged: request a revision, or remove the flags first" : undefined}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] bg-green-900/30 hover:bg-green-900/50 border border-green-700/50 text-green-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${fontSemi}`}
            >
              <CheckmarkFilled size={12} />
              Approve
            </button>
            <button
              type="button"
              onClick={() => onDecide("revision")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] bg-amber-900/30 hover:bg-amber-900/50 border border-amber-700/50 text-amber-300 transition-colors ${fontSemi}`}
            >
              <WarningFilled size={12} />
              Request Revision
            </button>
            <button
              type="button"
              onClick={() => onDecide("rejected")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] bg-red-900/30 hover:bg-red-900/50 border border-red-700/50 text-red-300 transition-colors ${fontSemi}`}
            >
              <CloseOutline size={12} />
              Reject
            </button>
          </div>

          {/* Text input */}
          <div className="shrink-0 border-t border-neutral-800/60 px-4 py-3 bg-neutral-950/40">
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKey}
                placeholder="Add a comment for the developer… (Enter to send)"
                className={`flex-1 resize-none bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-[13px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors leading-relaxed ${font}`}
              />
              <button
                type="button"
                onClick={handleSend}
                disabled={!draft.trim()}
                className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${draft.trim() ? "bg-blue-600 hover:bg-blue-500 text-white" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"}`}
              >
                <Send size={15} />
              </button>
            </div>
            <p className={`text-[10px] text-neutral-700 mt-1.5 ${font}`}>
              Shift+Enter for new line · Enter to send
            </p>
          </div>
        </>
      )}

      {/* Post-decision: keep chat input for follow-up comments */}
      {decision !== "pending" && (
        <div className="shrink-0 border-t border-neutral-800 px-4 py-3 bg-neutral-950/40">
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Add a follow-up comment…"
              className={`flex-1 resize-none bg-neutral-900 border border-neutral-700 rounded-xl px-3 py-2 text-[13px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors leading-relaxed ${font}`}
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={!draft.trim()}
              className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${draft.trim() ? "bg-blue-600 hover:bg-blue-500 text-white" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"}`}
            >
              <Send size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Left summary panel ────────────────────────────────────────────────────────

function ReviewerSummaryPanel({
  decision,
  flagCount,
  flags = {},
  reviewer = { name: "RR Team", initials: "RR" },
  rrId,
  rrDisplayId,
  submitter,
  rrTitle,
}: {
  decision: ReviewDecision;
  flagCount: number;
  flags?: Record<string, string>;
  reviewer?: { name: string; initials: string };
  rrId?: string;
  rrDisplayId?: string;
  submitter?: string;
  rrTitle?: string;
}) {
  const decisionLabel = {
    pending:  "Awaiting decision",
    approved: "Approved",
    revision: "Revision requested",
    rejected: "Rejected",
  }[decision];

  const ringClass = {
    pending:  "border-blue-600 bg-blue-950/20",
    approved: "border-green-500 bg-green-950/30",
    revision: "border-amber-500 bg-amber-950/20",
    rejected: "border-red-500 bg-red-950/20",
  }[decision];

  const icon = {
    pending:  null,
    approved: <CheckmarkFilled size={32} className="text-green-400" />,
    revision: <WarningFilled size={32} className="text-amber-400" />,
    rejected: <CloseOutline size={32} className="text-red-400" />,
  }[decision];

  return (
    <div className="w-72 shrink-0 border-r border-neutral-800 flex flex-col bg-neutral-950/60 overflow-y-auto">
      {/* Status ring */}
      <div className="flex flex-col items-center pt-8 pb-6 px-6 gap-4 border-b border-neutral-800">
        <div className="relative flex items-center justify-center">
          <div className={`w-20 h-20 rounded-full border-4 flex items-center justify-center transition-all duration-700 ${ringClass}`}>
            {icon}
          </div>
          {decision === "pending" && (
            <div className="absolute inset-0 rounded-full border-4 border-blue-500/25 animate-ping" />
          )}
        </div>
        <div className="text-center">
          <p className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>{decisionLabel}</p>
          <p className={`text-neutral-500 text-[12px] mt-1 leading-relaxed ${font}`}>
            {decision === "pending"
              ? "Review the RR and communicate your decision."
              : decision === "approved"
              ? "RR approved and forwarded for scheduling."
              : decision === "revision"
              ? "Developer must address comments and resubmit."
              : "RR rejected. Developer has been notified."}
          </p>
        </div>
      </div>

      {/* RR summary */}
      <div className="px-4 pt-5">
        <p className={`text-[10px] text-neutral-600 uppercase tracking-wider mb-3 ${font}`}>
          Submission details
        </p>
        <div className="border border-neutral-800 rounded-xl overflow-hidden">
          <div className="px-3 py-2.5 border-b border-neutral-800 bg-neutral-900/50">
            <p className={`text-[10px] text-neutral-500 uppercase tracking-wider ${font}`}>
              RR Summary
            </p>
          </div>
          <div className="px-3 py-3 flex flex-col gap-2">
            {[
              { label: "RR ID",      value: rrDisplayId ?? rrId ?? "—" },
              { label: "Title",      value: rrTitle ?? "—" },
              { label: "Submitted",  value: submitter ?? "—" },
              { label: "Type",       value: "Standard RR" },
              { label: "Fields flagged", value: String(flagCount) },
            ].map((row) => (
              <div key={row.label} className="flex items-start justify-between gap-3">
                <span className={`text-[10px] text-neutral-600 shrink-0 ${font}`}>{row.label}</span>
                <span className={`text-[11px] text-neutral-300 text-right truncate max-w-[130px] ${font} ${row.label === "Fields flagged" && flagCount > 0 ? "text-red-400" : ""}`}>
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Flagged fields */}
      {flagCount > 0 && (
        <div className="px-4 pt-5">
          <p className={`text-[10px] text-neutral-600 uppercase tracking-wider mb-3 ${font}`}>
            Flagged Fields
          </p>
          <div className="flex flex-col gap-2">
            {Object.entries(flags).filter(([, v]) => v).map(([key, comment]) => (
              <div key={key} className="border border-red-900/40 bg-red-950/20 rounded-lg px-3 py-2">
                <p className={`text-[11px] text-red-300 font-semibold ${fontSemi}`}>{humanize(key)}</p>
                <p className={`text-[10px] text-red-400/80 mt-0.5 leading-relaxed ${font}`}>{comment}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status timeline */}
      <div className="px-4 pt-5">
        <p className={`text-[10px] text-neutral-600 uppercase tracking-wider mb-3 ${font}`}>
          Review stages
        </p>
        {/* Reviewer team (current) */}
        <div className="flex items-stretch gap-3">
          <div className="flex flex-col items-center w-8 shrink-0">
            <div className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-semibold bg-blue-700 text-white shrink-0">
              {reviewer.initials}
            </div>
          </div>
          <div className={`flex-1 mb-2 rounded-lg border px-3 py-2.5 transition-all duration-300 ${
            decision === "approved" ? "border-green-800/30 bg-green-950/10" :
            decision === "revision" ? "border-amber-800/40 bg-amber-950/10" :
            decision === "rejected" ? "border-red-800/40 bg-red-950/10" :
            "border-blue-700/40 bg-blue-950/15"
          }`}>
            <div className="flex items-center justify-between gap-2">
              <p className={`text-sm text-neutral-100 ${fontSemi}`}>{reviewer.name}</p>
              {decision === "pending" ? (
                <Time size={14} className="text-blue-400" />
              ) : decision === "approved" ? (
                <CheckmarkFilled size={14} className="text-green-400" />
              ) : decision === "rejected" ? (
                <CloseOutline size={14} className="text-red-400" />
              ) : (
                <WarningFilled size={14} className="text-amber-400" />
              )}
            </div>
            <p className={`mt-0.5 text-[11px] flex items-center gap-1.5 ${font} ${
              decision === "pending" ? "text-blue-400" :
              decision === "approved" ? "text-green-400" :
              decision === "rejected" ? "text-red-400" :
              "text-amber-400"
            }`}>
              {decision === "pending" && (
                <span className="relative flex h-1.5 w-1.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-500" />
                </span>
              )}
              {decisionLabel}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Stage status bar (top bar) ────────────────────────────────────────────────

const STATUS_STYLE: Record<string, string> = {
  pending:   "bg-neutral-800 text-neutral-500 border-neutral-700",
  reviewing: "bg-blue-900/40 text-blue-300 border-blue-700/50",
  approved:  "bg-green-900/40 text-green-300 border-green-700/50",
  revise:    "bg-amber-900/40 text-amber-300 border-amber-700/50",
  rejected:  "bg-red-900/40 text-red-300 border-red-700/50",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending", reviewing: "Under review", approved: "Approved",
  revise: "Revision", rejected: "Rejected",
};

function StageStatusBar({ statuses }: { statuses: Record<string, string> }) {
  return (
    <div className="flex items-center gap-2">
      {STAGES.map((s) => {
        const status = statuses[s.id] ?? "pending";
        return (
          <div key={s.id} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] ${STATUS_STYLE[status]} ${font}`}>
            <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[8px] ${fontSemi} ${s.color}`}>
              {s.initials}
            </span>
            <span>{s.team}</span>
            <span className="opacity-60">·</span>
            <span>{STATUS_LABEL[status]}</span>
          </div>
        );
      })}
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

interface ReviewerApprovalPageProps {
  flagCount?: number;
  flags?: Record<string, string>;
  reviewer?: { name: string; initials: string };
  onRevise: () => void;
  rrId?: string;
}

const EMPTY_TOPS: TopsDeploymentInfo = { crNumber: "", crExecutor: "", crPresentationDate: "", plannedDeployment: "" };

const TOPS_LABELS: Record<keyof TopsDeploymentInfo, string> = {
  crNumber: "CR Number", crExecutor: "CR Executor",
  crPresentationDate: "CR Presentation Date", plannedDeployment: "Planned Deployment",
};

function serverMsgToReview(m: ChatMessage): ReviewMessage {
  return {
    id: typeof m.id === "number" ? m.id : crypto.randomUUID(),
    // from developer perspective: "you"=developer, "team"=reviewer
    from: m.from === "team" ? "reviewer" : "developer",
    text: m.text,
    timestamp: m.timestamp
      ? new Date(m.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : nowTime(),
  };
}

export function ReviewerApprovalPage({ flagCount = 0, flags, reviewer, onRevise, rrId }: ReviewerApprovalPageProps) {
  const [decision, setDecision] = useState<ReviewDecision>("pending");
  const [messages, setMessages] = useState<ReviewMessage[]>([]);
  const isTops = reviewer?.initials === "TP";
  const [topsDraft, setTopsDraft] = useState<TopsDeploymentInfo>(EMPTY_TOPS);
  const [topsSaved, setTopsSaved] = useState<TopsDeploymentInfo>(EMPTY_TOPS);
  const { data: serverTops } = useTopsInfo(isTops ? rrId ?? "" : "");
  const updateTops = useUpdateTopsInfo();
  // start from what is already saved for this RR
  useEffect(() => {
    if (!serverTops) return;
    const saved: TopsDeploymentInfo = {
      crNumber: serverTops.cr_number ?? "",
      crExecutor: serverTops.cr_executor ?? "",
      crPresentationDate: serverTops.cr_presentation_date ?? "",
      plannedDeployment: serverTops.planned_deployment ?? "",
    };
    setTopsDraft(saved);
    setTopsSaved(saved);
  }, [serverTops?.cr_number, serverTops?.cr_executor, serverTops?.cr_presentation_date, serverTops?.planned_deployment]);

  const { data: currentRR } = useRR(rrId ?? "");
  const patchStage  = usePatchStage();
  const sendMessage = useSendMessage();
  const { data: serverMessages } = useChatMessages(rrId ?? "");
  const { data: serverStages }   = useApprovalStages(rrId ?? "");

  // Sync messages from backend — replaces INITIAL_MESSAGES once server data loads
  useEffect(() => {
    if (!serverMessages?.length) return;
    setMessages(serverMessages.map(serverMsgToReview));
  }, [serverMessages]);

  // Derive stageId from reviewer initials (matches DEFAULT_STAGES on the backend)
  const stageId = reviewer?.initials === "PR" ? "privacy" : reviewer?.initials === "TP" ? "tops" : "rr-team";

  // The decision is what the server holds for this stage, not just what was clicked in this visit: reopening an RR that
  // was already approved (or sent back) must show that, or the reviewer sees "Awaiting decision" and decides twice.
  const savedStatus = serverStages?.find((s) => s.stage_id === stageId)?.status;
  useEffect(() => {
    const fromServer: Record<string, ReviewDecision> = { approved: "approved", revise: "revision", rejected: "rejected", reviewing: "pending", pending: "pending" };
    const next = savedStatus ? fromServer[savedStatus] : undefined;
    if (next) setDecision(next);
  }, [savedStatus]);

  // Build a status map for all stages, overriding own stage with local decision
  const decisionToStatus: Record<ReviewDecision, string> = {
    pending: "reviewing", approved: "approved", revision: "revise", rejected: "rejected",
  };
  const allStatuses: Record<string, string> = Object.fromEntries(
    (serverStages ?? []).map((s) => [s.stage_id, stageStatusToApproval(s.status)])
  );
  allStatuses[stageId] = decisionToStatus[decision];

  // An RR that came back after a send-back: the stage is under review again and still carries the earlier flags.
  const ownStage = currentRR?.stages.find((s) => s.stage_id === stageId);
  const round = ownStage?.status === "reviewing"
    ? previousRound(ownStage.flags ?? {}, ownStage.responses ?? {}, currentRR as unknown as Record<string, unknown>)
    : [];

  function handleSend(text: string) {
    setMessages((m) => [...m, { id: crypto.randomUUID(), from: "reviewer", text, timestamp: nowTime() }]);
    if (rrId) sendMessage.mutate({ rrId, stageId, fromRole: "team", text });
  }

  function handleDecide(d: ReviewDecision) {
    setDecision(d);
    const decisionMessages: Record<ReviewDecision, string> = {
      pending:  "",
      approved: "I've reviewed the RR and everything looks good. Approved ✓",
      revision: `I've completed my review. ${flagCount > 0 ? `There are ${flagCount} field(s) that need to be corrected — please address the flagged comments and resubmit.` : "Please address the comments above and resubmit."}`,
      rejected: "After review, I'm unable to approve this RR in its current form. Please address all concerns and discuss with your lead before resubmitting.",
    };
    const msg = decisionMessages[d];
    if (msg) {
      setMessages((m) => [...m, { id: crypto.randomUUID(), from: "reviewer", text: msg, timestamp: nowTime() }]);
      if (rrId) sendMessage.mutate({ rrId, stageId, fromRole: "team", text: msg });
    }
    if (rrId) {
      const backendStatus = d === "approved" ? "approved" : d === "pending" ? "reviewing" : "revise";
      patchStage.mutate({
        rrId, stageId, status: backendStatus,
        ...(d === "revision" && flags ? { flags, snapshot: snapshotOf(flags, currentRR as unknown as Record<string, unknown>) } : {}),
      });
    }
  }

  const handleTopsInfoChange = useCallback(
    (field: keyof TopsDeploymentInfo, val: string) => setTopsDraft((prev) => ({ ...prev, [field]: val })),
    []
  );

  const handleTopsSave = useCallback(() => {
    const autoMsgs: ReviewMessage[] = (Object.keys(topsDraft) as (keyof TopsDeploymentInfo)[])
      .filter((k) => topsDraft[k] !== topsSaved[k] && topsSaved[k])
      .map((k) => ({
        id: crypto.randomUUID(),
        from: "reviewer" as const,
        text: `[Automated] ${TOPS_LABELS[k]} has been changed from "${topsSaved[k]}" to "${topsDraft[k]}"`,
        timestamp: nowTime(),
      }));
    if (autoMsgs.length) setMessages((m) => [...m, ...autoMsgs]);
    if (!rrId) { setTopsSaved({ ...topsDraft }); return; }
    updateTops.mutate(
      {
        rrId,
        cr_number: topsDraft.crNumber,
        cr_executor: topsDraft.crExecutor,
        cr_presentation_date: topsDraft.crPresentationDate,
        planned_deployment: topsDraft.plannedDeployment,
      },
      {
        onSuccess: () => setTopsSaved({ ...topsDraft }),
        // e.g. the CR number was already issued to another RR: say so in the chat, keep the edit
        onError: (err) => setMessages((m) => [...m, { id: crypto.randomUUID(), from: "reviewer" as const, text: `[Automated] Not saved: ${(err as Error).message}`, timestamp: nowTime() }]),
      },
    );
  }, [topsDraft, topsSaved, rrId, updateTops]);

  return (
    <div className="flex-1 h-full overflow-hidden bg-[#000000] flex flex-col">
      {/* Top bar */}
      <div className="shrink-0 border-b border-neutral-800 bg-neutral-950/80 px-6 py-3 flex items-center justify-between gap-4">
        <div>
          <p className={`text-neutral-100 text-sm font-semibold ${fontSemi}`}>RR Review</p>
          <p className={`text-neutral-600 text-[11px] mt-0.5 ${font}`}>
            {decision === "pending"
              ? `Review in progress — ${currentRR?.display_id ?? rrId ?? ""}`
              : decision === "approved"
              ? "Decision submitted — approved"
              : decision === "revision"
              ? "Decision submitted — revision requested"
              : "Decision submitted — rejected"}
          </p>
        </div>
        <StageStatusBar statuses={allStatuses} />
      </div>

      {/* Body */}
      <div className="flex-1 flex overflow-hidden">
        <ReviewerSummaryPanel decision={decision} flagCount={flagCount} flags={flags} reviewer={reviewer} rrId={rrId} rrDisplayId={currentRR?.display_id ?? undefined} submitter={currentRR?.created_by ?? undefined} rrTitle={currentRR?.title ?? undefined} />
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <PreviousRoundPanel items={round} />
        <ReviewerChatBox
          messages={messages}
          decision={decision}
          flagCount={flagCount}
          onSend={handleSend}
          onDecide={handleDecide}
          onRevise={onRevise}
          topsDraft={isTops ? topsDraft : undefined}
          topsSaved={isTops ? topsSaved : undefined}
          onTopsInfoChange={isTops ? handleTopsInfoChange : undefined}
          onTopsSave={isTops ? handleTopsSave : undefined}
        />
        </div>
      </div>
    </div>
  );
}
