// ApprovalChatBox.tsx
// Right panel: live chat thread between the developer and approval teams.
// Displays all messages chronologically, grouped by sender visually.
// Developer can reply; messages are threaded under the active stage.
// Also shows a sticky "revise and resubmit" banner when revision is required.

import { useEffect, useRef, useState } from "react";
import { Send, Renew, WarningFilled } from "@carbon/icons-react";
import { STAGES, topsInfoFilled } from "./RRApprovalTypes";
import type { ApprovalStage, ApprovalStatus, ChatMessage, TopsDeploymentInfo } from "./RRApprovalTypes";
import { font, fontSemi } from "../../styles/tokens";

// ── Single message bubble ─────────────────────────────────────────────────────

function MessageBubble({ msg, stages }: { msg: ChatMessage; stages: ApprovalStage[] }) {
  const isYou = msg.from === "you";
  const stage = stages.find((s) => s.id === msg.stageId);

  if (isYou) {
    return (
      <div className="flex flex-col items-end gap-0.5">
        <div className="flex items-end gap-2">
          <div className={`max-w-[240px] px-3 py-2 rounded-2xl rounded-br-sm bg-blue-600 text-white text-[12px] leading-relaxed ${font}`}>
            {msg.text}
          </div>
        </div>
        <span className={`text-[10px] text-neutral-700 mr-1 ${font}`}>{msg.timestamp}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-0.5">
      <div className="flex items-end gap-2">
        <div
          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[9px] ${fontSemi} ${stage?.color ?? "bg-neutral-700 text-neutral-300"} mb-0.5`}
        >
          {stage?.initials ?? "??"}
        </div>
        <div className={`max-w-[240px] px-3 py-2 rounded-2xl rounded-bl-sm bg-neutral-800 border border-neutral-700/50 text-neutral-200 text-[12px] leading-relaxed ${font}`}>
          <span className={`block text-[10px] text-neutral-500 mb-0.5 ${font}`}>
            {stage?.team ?? msg.stageId}
          </span>
          {msg.text}
        </div>
      </div>
      <span className={`text-[10px] text-neutral-700 ml-8 ${font}`}>{msg.timestamp}</span>
    </div>
  );
}

// ── Stage divider ─────────────────────────────────────────────────────────────

function StageDivider({ stageId, stages }: { stageId: string; stages: ApprovalStage[] }) {
  const stage = stages.find((s) => s.id === stageId);
  return (
    <div className="flex items-center gap-2 my-2">
      <div className="flex-1 h-px bg-neutral-800" />
      <span className={`text-[10px] text-neutral-600 flex items-center gap-1.5 ${font}`}>
        <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[7px] ${fontSemi} ${stage?.color ?? "bg-neutral-700 text-white"}`}>
          {stage?.initials?.[0] ?? "?"}
        </span>
        {stage?.team ?? stageId}
      </span>
      <div className="flex-1 h-px bg-neutral-800" />
    </div>
  );
}

// ── TOPs deployment fields form ───────────────────────────────────────────────

function TopsDeploymentCard({
  info,
  onChange,
  approved,
  blocked,
}: {
  info: TopsDeploymentInfo;
  onChange: (field: keyof TopsDeploymentInfo, val: string) => void;
  approved: boolean;
  blocked: boolean;
}) {
  const filled = topsInfoFilled(info);
  const fields: { key: keyof TopsDeploymentInfo; label: string; placeholder: string; type?: string }[] = [
    { key: "crNumber",           label: "CR Number",             placeholder: "e.g. CR-2024-0042" },
    { key: "crExecutor",         label: "CR Executor",           placeholder: "Name or email" },
    { key: "crPresentationDate", label: "CR Presentation Date",  placeholder: "DD Mon YYYY", type: "date" },
    { key: "plannedDeployment",  label: "Planned Deployment",    placeholder: "DD Mon YYYY", type: "date" },
  ];

  return (
    <div className={`mx-1 my-2 rounded-xl border p-4 ${approved ? "border-neutral-700 bg-neutral-900/60" : "border-orange-800/50 bg-orange-950/20"}`}>
      <div className="flex items-center gap-2 mb-3">
        <div className="w-4 h-4 rounded-full bg-orange-700 flex items-center justify-center text-[8px] text-white font-bold shrink-0">
          TP
        </div>
        <p className={`text-[12px] text-neutral-200 ${fontSemi}`}>
          TOPs Deployment Details
        </p>
        {approved && (
          <span className={`ml-auto text-[10px] px-2 py-0.5 rounded-full bg-green-900/40 text-green-400 border border-green-800/40 ${font}`}>
            Approved
          </span>
        )}
        {!approved && !filled && (
          <span className={`ml-auto text-[10px] px-2 py-0.5 rounded-full bg-orange-900/40 text-orange-400 border border-orange-800/40 ${font}`}>
            Required before approval
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2">
        {fields.map(({ key, label, placeholder, type }) => (
          <div key={key} className="flex flex-col gap-0.5">
            <label className={`text-[10px] text-neutral-500 ${font}`}>{label}</label>
            <input
              type={type ?? "text"}
              value={info[key]}
              onChange={(e) => onChange(key, e.target.value)}
              placeholder={placeholder}
              className={`w-full bg-neutral-800 border rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-50 placeholder:text-neutral-600 outline-none transition-colors ${font} ${
                !info[key] && !approved ? "border-orange-800/60 focus:border-orange-600" : "border-neutral-700 focus:border-neutral-500"
              }`}
            />
          </div>
        ))}
      </div>

      {blocked && (
        <p className={`mt-2.5 text-[11px] text-orange-400 ${font}`}>
          ⚠ Complete all 4 fields to enable TOPs approval.
        </p>
      )}

      {!approved && filled && (
        <p className={`mt-2.5 text-[11px] text-green-400 ${font}`}>
          ✓ All fields complete — click the TOPs badge above to approve.
        </p>
      )}

      {approved && (
        <p className={`mt-2.5 text-[10px] text-neutral-600 ${font}`}>
          Fields remain editable after approval — changes are recorded as automated messages.
        </p>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface ApprovalChatBoxProps {
  messages: ChatMessage[];
  statuses: Record<string, ApprovalStatus>;
  onSendMessage: (text: string) => void;
  onRevise: () => void;
  anyRevise: boolean;
  /** Override which stages to use for the "all approved" check. Defaults to global STAGES. */
  stages?: ApprovalStage[];
  /** TOPs deployment info (only when tops stage is present in stages). */
  topsInfo?: TopsDeploymentInfo;
  onTopsInfoChange?: (field: keyof TopsDeploymentInfo, val: string) => void;
  topsApproveBlocked?: boolean;
}

export function ApprovalChatBox({
  messages,
  statuses,
  onSendMessage,
  onRevise,
  anyRevise,
  stages: stagesProp,
  topsInfo,
  onTopsInfoChange,
  topsApproveBlocked = false,
}: ApprovalChatBoxProps) {
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const stages = stagesProp ?? STAGES;
  const topsStatus = statuses["tops"];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleSend() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft("");
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  // Inject stage dividers between messages from different stages
  const renderedItems: React.ReactNode[] = [];
  let lastStageId = "";

  messages.forEach((msg) => {
    if (msg.from === "team" && msg.stageId !== lastStageId) {
      renderedItems.push(
        <StageDivider key={`divider-${msg.stageId}-${msg.id}`} stageId={msg.stageId} stages={stages} />
      );
      lastStageId = msg.stageId;
    }
    renderedItems.push(<MessageBubble key={msg.id} msg={msg} stages={stages} />);
  });

  const allApproved = stages.every((s) => statuses[s.id] === "approved");

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* ── Chat header ────────────────────────────────────────────────────── */}
      <div className="shrink-0 px-5 py-3.5 border-b border-neutral-800 bg-neutral-950/40">
        <p className={`text-neutral-100 text-sm font-semibold ${fontSemi}`}>Approval Chat</p>
        <p className={`text-neutral-600 text-[11px] mt-0.5 ${font}`}>
          Messages from review teams appear here
        </p>
      </div>

      {/* ── Revise banner ──────────────────────────────────────────────────── */}
      {anyRevise && (
        <div className="shrink-0 mx-4 mt-3 flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-amber-950/30 border border-amber-700/40">
          <WarningFilled size={14} className="text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className={`text-[12px] text-amber-200 font-semibold ${fontSemi}`}>
              Revision requested
            </p>
            <p className={`text-[11px] text-amber-400/80 mt-0.5 ${font}`}>
              Address the feedback above, then revise and resubmit.
            </p>
          </div>
          <button
            type="button"
            onClick={onRevise}
            className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] bg-amber-700/40 hover:bg-amber-700/60 border border-amber-600/40 text-amber-200 transition-colors ${font}`}
          >
            <Renew size={11} />
            Revise
          </button>
        </div>
      )}

      {/* ── All approved banner ───────────────────────────────────────────── */}
      {allApproved && (
        <div className="shrink-0 mx-4 mt-3 flex items-center gap-2 px-3.5 py-3 rounded-xl bg-green-950/30 border border-green-700/40">
          <span className="text-green-400 text-base">✓</span>
          <p className={`text-[12px] text-green-300 ${font}`}>
            All teams have approved this task — ready for scheduling.
          </p>
        </div>
      )}

      {/* ── Message list ───────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3">
        {renderedItems}
        {topsInfo && onTopsInfoChange && (topsStatus === "reviewing" || topsStatus === "approved") && (
          <TopsDeploymentCard
            info={topsInfo}
            onChange={onTopsInfoChange}
            approved={topsStatus === "approved"}
            blocked={topsApproveBlocked}
          />
        )}
        <div ref={bottomRef} />
      </div>

      {/* ── Reply input ────────────────────────────────────────────────────── */}
      {!allApproved && (
        <div className="shrink-0 border-t border-neutral-800 px-4 py-3 bg-neutral-950/40">
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Reply to the review team… (Enter to send)"
              className={`
                flex-1 resize-none bg-neutral-900 border border-neutral-700 rounded-xl
                px-3 py-2 text-[13px] text-neutral-50 placeholder:text-neutral-600
                outline-none focus:border-neutral-500 transition-colors
                leading-relaxed ${font}
              `}
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={!draft.trim()}
              className={`
                shrink-0 w-9 h-9 rounded-xl flex items-center justify-center
                transition-colors
                ${draft.trim()
                  ? "bg-blue-600 hover:bg-blue-500 text-white"
                  : "bg-neutral-800 text-neutral-600 cursor-not-allowed"}
              `}
            >
              <Send size={15} />
            </button>
          </div>
          <p className={`text-[10px] text-neutral-700 mt-1.5 ${font}`}>
            Shift+Enter for new line · Enter to send
          </p>
        </div>
      )}
    </div>
  );
}
