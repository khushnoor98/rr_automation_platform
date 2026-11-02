import { useState } from "react";
import { Chat, SplitScreen, Ai } from "@carbon/icons-react";
import { FormAssistantView } from "../agent/FormAssistantView";
import { IdentifiersLinker } from "../agent/IdentifiersLinker";
import { SubmitDetails } from "../agent/SubmitDetails";
import { useRR, useRRGate } from "../../../hooks/useRRs";
import { font, fontSemi } from "../../styles/tokens";

type ViewMode = "chat" | "form";

// ── Empty state — no RR open ─────────────────────────────────────────────────
// Each RR keeps its own assistant thread, so without an open RR there is no
// conversation to show. Lists recent per-RR threads found in localStorage.

const STORE_PREFIX = "rr_assistant_state:";

interface RecentThread {
  rrId: string;
  snippet: string;
  timestamp: string;
}

function listRecentThreads(limit = 3): RecentThread[] {
  const threads: RecentThread[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(STORE_PREFIX)) continue;
    try {
      const state = JSON.parse(localStorage.getItem(key) ?? "null");
      const last = state?.messages?.[state.messages.length - 1];
      if (!last) continue;
      threads.push({
        rrId: key.slice(STORE_PREFIX.length),
        snippet: last.text ?? "",
        timestamp: last.timestamp ?? "",
      });
    } catch {
      // corrupt entry — skip
    }
  }
  return threads.slice(0, limit);
}

function NoRRSelected({
  onChooseRR,
  onNewRR,
  onOpenThread,
}: {
  onChooseRR?: () => void;
  onNewRR?: () => void;
  onOpenThread?: (rrId: string) => void;
}) {
  const [recent] = useState(listRecentThreads);

  return (
    <div className={`flex-1 flex flex-col items-center justify-center gap-4 px-4 bg-neutral-950 ${font}`}>
      <div className="w-12 h-12 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center">
        <Ai size={22} className="text-blue-400" />
      </div>
      <div className="flex flex-col items-center gap-1.5 text-center">
        <p className={`text-neutral-200 text-base ${fontSemi}`}>No RR selected</p>
        <p className="text-neutral-500 text-sm max-w-xs leading-relaxed">
          Each RR keeps its own assistant thread. Pick an RR from your dashboard, or start a new
          draft and the assistant will set it up with you.
        </p>
      </div>
      <div className="flex items-center gap-2.5 mt-1">
        <button
          onClick={onChooseRR}
          className={`px-4 py-2 rounded-lg text-sm text-neutral-300 border border-neutral-700 hover:bg-neutral-900 transition-colors ${font}`}
        >
          Choose an RR
        </button>
        <button
          onClick={onNewRR}
          className={`px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 transition-colors ${font}`}
        >
          Start a new RR
        </button>
      </div>

      {recent.length > 0 && (
        <div className="w-full max-w-sm flex flex-col gap-1.5 mt-5">
          <span className="text-[11px] uppercase tracking-wide text-neutral-600 px-1">Recent threads</span>
          {recent.map((t) => (
            <button
              key={t.rrId}
              onClick={() => onOpenThread?.(t.rrId)}
              className="flex items-center gap-2.5 border border-neutral-800 rounded-xl px-3 py-2.5 hover:bg-neutral-900 transition-colors text-left"
            >
              <span className={`text-[12px] ${fontSemi} text-blue-300 shrink-0`}>{t.rrId}</span>
              <span className={`text-[12px] text-neutral-400 flex-1 truncate ${font}`}>{t.snippet}</span>
              <span className="text-[10px] text-neutral-600 shrink-0">{t.timestamp}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
// Both representations render FormAssistantView over the same per-RR persisted
// conversation/state — "Chat" is just the panel full-width, "Side by side"
// adds the AI-fillable page pane next to it. key={rrId} remounts the view when
// the open RR changes so the right thread loads.

export function RRAgentPage({
  rrId,
  onChooseRR,
  onNewRR,
  onOpenThread,
}: {
  rrId?: string;
  onChooseRR?: () => void;
  onNewRR?: () => void;
  onOpenThread?: (rrId: string) => void;
}) {
  const [viewMode, setViewMode] = useState<ViewMode>("chat");
  const { data: rr } = useRR(rrId ?? "");
  const { data: gate } = useRRGate(rrId ?? "");

  return (
    <div className={`flex-1 flex flex-col overflow-hidden bg-[#000000] ${font}`}>
      {/* Header */}
      <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0">
        <div>
          <h1 className={`text-neutral-50 text-lg ${fontSemi}`}>RR Assistant</h1>
          <p className="text-neutral-500 text-sm">Every RR keeps its own thread{rrId ? " — you're in one now" : ""}</p>
        </div>
        {rrId && (
          <div className="flex items-center rounded-lg border border-neutral-800 p-0.5">
            <button
              onClick={() => setViewMode("chat")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors ${
                viewMode === "chat" ? "bg-neutral-800 text-neutral-100" : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              <Chat size={14} />
              Chat
            </button>
            <button
              onClick={() => setViewMode("form")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors ${
                viewMode === "form" ? "bg-neutral-800 text-neutral-100" : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              <SplitScreen size={14} />
              Side by side
            </button>
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 flex overflow-hidden">
        {rrId ? (
          <div className="flex-1 flex flex-col overflow-hidden">
          {
            // key={rrId} — switching RRs remounts and loads that RR's thread
            <FormAssistantView
              key={`chat-${rrId}`}
              chatOnly={viewMode === "chat"}
              rrId={rrId}
              rrLabel={rr?.display_id ?? undefined}
              rrTitle={rr?.title}
              rrStatus={rr?.status}
              rrType={rr?.type}
              stillNeeded={gate?.missing}
              identifiersLinked={!!rr?.use_case_number && ((rr.rr_type ?? "normal") !== "normal" || !!rr.arb_number)}
              setup={<>
                <IdentifiersLinker key={`ids-${rrId}`} rrId={rrId} />
                <SubmitDetails rrId={rrId} />
              </>}
              onSwitchRR={onChooseRR}
            />
          }
          </div>
        ) : (
          <NoRRSelected onChooseRR={onChooseRR} onNewRR={onNewRR} onOpenThread={onOpenThread} />
        )}
      </div>
    </div>
  );
}
