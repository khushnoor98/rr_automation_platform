import { useEffect, useRef, useState } from "react";
import { SendFilled } from "@carbon/icons-react";
import { DraftCard } from "./DraftCard";
import { inputClass, font } from "../../styles/tokens";
import type { AgentVM, RRSection } from "../../../lib/agentTypes";

interface ChatThreadProps {
  vm: AgentVM;
  onSend: (text: string) => void;
  onAccept: (section: RRSection) => void;
  onEdit: (section: RRSection, key: string, value: string) => void;
}

export function ChatThread({ vm, onSend, onAccept, onEdit }: ChatThreadProps) {
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const cardIndexRef = useRef(0);

  // Reset card counter on new session
  useEffect(() => { cardIndexRef.current = 0; }, [vm.threadId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [vm.timeline]);

  function handleSend() {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    onSend(text);
  }

  let cardCount = 0;

  return (
    <div className={`flex-1 flex flex-col overflow-hidden ${font}`}>
      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {vm.timeline.map((entry, i) => {
          if (entry.kind === "message") {
            const isUser = entry.role === "user";
            return (
              <div key={i} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? "bg-blue-600/20 border border-blue-600/30 text-neutral-100"
                      : "bg-neutral-900 border border-neutral-800 text-neutral-200"
                  }`}
                >
                  {entry.text}
                </div>
              </div>
            );
          }
          // card
          cardCount++;
          return (
            <DraftCard
              key={i}
              card={entry.card}
              index={cardCount}
              onAccept={onAccept}
              onEdit={onEdit}
            />
          );
        })}

        {vm.phase === "interrupted" && (
          <p className="text-center text-neutral-600 text-xs py-1">
            Waiting for your review — accept or edit the cards above
          </p>
        )}

        {vm.phase === "streaming" && (
          <div className="flex gap-1 px-1 py-2">
            <span className="w-1.5 h-1.5 rounded-full bg-neutral-600 animate-bounce [animation-delay:0ms]" />
            <span className="w-1.5 h-1.5 rounded-full bg-neutral-600 animate-bounce [animation-delay:150ms]" />
            <span className="w-1.5 h-1.5 rounded-full bg-neutral-600 animate-bounce [animation-delay:300ms]" />
          </div>
        )}

        {vm.error && (
          <div className="rounded-lg px-4 py-2.5 bg-red-900/20 border border-red-800/40 text-red-400 text-sm">
            {vm.error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input — live while a section is under review: free text is sent to the
          agent as a natural-language revision instruction for that section. */}
      <div className="border-t border-neutral-800 px-4 py-3 flex gap-2 shrink-0">
        <input
          className={`${inputClass} flex-1`}
          placeholder={
            vm.phase === "interrupted"
              ? "Ask for changes in plain English — e.g. “push the ETA out a week”…"
              : "Waiting for the agent…"
          }
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleSend()}
          disabled={vm.phase !== "interrupted"}
        />
        <button
          onClick={handleSend}
          disabled={vm.phase !== "interrupted" || !draft.trim()}
          className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors shrink-0"
        >
          <SendFilled size={16} />
        </button>
      </div>
    </div>
  );
}
