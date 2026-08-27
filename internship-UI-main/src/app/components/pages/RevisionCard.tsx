import { useState } from "react";
import { ChatBot, CheckmarkFilled } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import type { RevisionItem } from "./RevisionTypes";

interface RevisionCardProps {
  item: RevisionItem;
  onResolved: (id: string) => void;
}

export function RevisionCard({ item, onResolved }: RevisionCardProps) {
  const [updatedText, setUpdatedText] = useState("");
  const [sliding, setSliding] = useState(false);
  const [gone, setGone] = useState(false);

  function handleSubmit() {
    if (!updatedText.trim()) return;
    setSliding(true);
    setTimeout(() => {
      onResolved(item.id);
      setGone(true);
    }, 350);
  }

  if (gone) return null;

  return (
    <div
      className={`
        border border-neutral-800 rounded-xl overflow-hidden bg-neutral-950
        transition-all duration-[350ms] ease-in-out
        ${sliding ? "opacity-0 translate-x-16 pointer-events-none" : "opacity-100 translate-x-0"}
      `}
    >
      {/* Card header */}
      <div className="px-5 pt-4 pb-3 border-b border-neutral-800/60">
        <span className={`inline-block text-[10px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 mb-2 ${font}`}>
          {item.sectionLabel}
        </span>
        <p className={`text-neutral-100 text-sm font-semibold ${fontSemi}`}>{item.fieldLabel}</p>
      </div>

      {/* RR Team feedback row */}
      <div className="px-5 py-3 border-b border-neutral-800/60 flex items-start gap-2.5">
        <ChatBot size={14} className="text-amber-400 shrink-0 mt-0.5" />
        <div>
          <p className={`text-[11px] text-amber-400 font-semibold mb-0.5 ${fontSemi}`}>RR Team Feedback</p>
          <p className={`text-[12px] text-amber-300/80 leading-relaxed ${font}`}>{item.feedback}</p>
        </div>
      </div>

      {/* Two-column response area */}
      <div className="grid grid-cols-2 divide-x divide-neutral-800">
        {/* Left — current response */}
        <div className="px-5 py-4">
          <p className={`text-[10px] text-neutral-500 uppercase tracking-wider mb-2 ${font}`}>
            Current Response
          </p>
          <div className={`text-[13px] text-neutral-300 leading-relaxed bg-neutral-900/50 rounded-lg px-3 py-2.5 min-h-[80px] ${font}`}>
            {item.currentResponse}
          </div>
        </div>

        {/* Right — updated response */}
        <div className="px-5 py-4 flex flex-col gap-3">
          <p className={`text-[10px] text-neutral-500 uppercase tracking-wider ${font}`}>
            Updated Response
          </p>
          <textarea
            rows={4}
            value={updatedText}
            onChange={(e) => setUpdatedText(e.target.value)}
            placeholder="Enter your revised response here..."
            className={`
              flex-1 resize-none rounded-lg px-3 py-2.5 text-[13px] text-neutral-50
              placeholder:text-neutral-600 outline-none leading-relaxed transition-colors
              bg-neutral-900 border
              ${updatedText ? "border-yellow-500/60 focus:border-yellow-400/80" : "border-neutral-700 focus:border-neutral-500"}
              ${font}
            `}
          />
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!updatedText.trim()}
            className={`
              flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-[13px] transition-colors self-end
              ${fontSemi}
              ${updatedText.trim()
                ? "bg-green-700 hover:bg-green-600 text-white"
                : "bg-neutral-800 text-neutral-600 cursor-not-allowed"}
            `}
          >
            <CheckmarkFilled size={14} />
            Submit Update
          </button>
        </div>
      </div>
    </div>
  );
}
