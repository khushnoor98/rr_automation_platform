// AgentDraftPanel — the section-by-section AI drafting flow (draft → pause for
// review → accept/edit → next section), backed by /agents/stream + /agents/resume.
// Distinct from FormAssistantView's plain Q&A chat (/agents/chat): this one drives
// the LangGraph interrupt loop and is what the H-6 checkpoint-persistence fix
// actually protects. Uses the RR's own id as the thread id, so a page reload (or
// a rr-agent restart) picks the same thread back up.

import { useState } from "react";
import { Ai } from "@carbon/icons-react";
import { ChatThread } from "./ChatThread";
import { useAgentStream } from "../../../hooks/useAgentStream";
import { inputClass, font, fontSemi } from "../../styles/tokens";
import type { RRSection } from "../../../lib/agentTypes";

export function AgentDraftPanel({ rrId }: { rrId: string }) {
  const { vm, start, resume, sendMessage } = useAgentStream();
  const [brief, setBrief] = useState("");
  // Edits made to a card's fields before it's accepted — held locally and sent as
  // one batch with the accept, since each resume() call advances the graph past
  // the current section's interrupt (see review_loop_node in graph.py).
  const [pendingEdits, setPendingEdits] = useState<Record<string, Record<string, string>>>({});

  function handleStart() {
    const text = brief.trim();
    if (!text) return;
    start(text, "", rrId);
  }

  function handleEdit(section: RRSection, key: string, value: string) {
    setPendingEdits(prev => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
  }

  function handleAccept(section: RRSection) {
    const edits = pendingEdits[section];
    const fields = edits ? Object.entries(edits).map(([key, value]) => ({ key, value })) : undefined;
    resume({ section, action: fields?.length ? "edit" : "accept", fields });
    setPendingEdits(prev => {
      const next = { ...prev };
      delete next[section];
      return next;
    });
  }

  if (vm.phase === "idle") {
    return (
      <div className={`flex-1 flex flex-col items-center justify-center gap-4 px-4 ${font}`}>
        <div className="w-12 h-12 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center">
          <Ai size={22} className="text-blue-400" />
        </div>
        <div className="flex flex-col items-center gap-1.5 text-center max-w-sm">
          <p className={`text-neutral-200 text-base ${fontSemi}`}>Draft this RR with AI</p>
          <p className="text-neutral-500 text-sm leading-relaxed">
            Describe the change. The agent drafts each section and pauses for your review before
            moving to the next one.
          </p>
        </div>
        <div className="w-full max-w-sm flex flex-col gap-2.5">
          <textarea
            className={`${inputClass} min-h-20 resize-none`}
            placeholder="e.g. Add a dark mode toggle to the settings page"
            value={brief}
            onChange={e => setBrief(e.target.value)}
            onKeyDown={e => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), handleStart())}
          />
          <button
            onClick={handleStart}
            disabled={!brief.trim()}
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${font}`}
          >
            Start drafting
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {vm.phase === "done" && (
        <div className="px-5 py-2.5 bg-green-900/20 border-b border-green-800/40 text-green-400 text-xs shrink-0">
          Draft complete — every section has been reviewed. Switch to "Chat" or "Side by side" to
          keep refining the form.
        </div>
      )}
      <ChatThread vm={vm} onSend={sendMessage} onAccept={handleAccept} onEdit={handleEdit} />
    </div>
  );
}
