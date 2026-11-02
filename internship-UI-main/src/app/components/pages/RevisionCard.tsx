import { useState } from "react";
import { ChatBot, CheckmarkFilled, ArrowRight } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import type { RevisionItem } from "./RevisionTypes";

interface RevisionCardProps {
  item: RevisionItem;
  onResolved: (id: string, response: string) => void;
  onGoToField: (id: string) => void;
}

export function RevisionCard({ item, onResolved, onGoToField }: RevisionCardProps) {
  const [note, setNote] = useState("");
  const [sliding, setSliding] = useState(false);
  const [gone, setGone] = useState(false);

  // "Changed" means the field itself was edited and saved, not that a reply was typed. Flags raised before
  // snapshots existed have nothing to compare with, so for those a saved value is the best check available.
  const current = item.currentResponse;
  const changed = item.baseline !== undefined ? current !== item.baseline : current.trim() !== "";

  function handleSubmit() {
    if (!changed) return;
    setSliding(true);
    setTimeout(() => {
      onResolved(item.id, note.trim() || `Updated to: ${current || "(cleared)"}`);
      setGone(true);
    }, 350);
  }

  if (gone) return null;

  return (
    <div
      className={`
        border rounded-xl overflow-hidden bg-neutral-950
        transition-all duration-[350ms] ease-in-out
        ${changed ? "border-green-800/60" : "border-neutral-800"}
        ${sliding ? "opacity-0 translate-x-16 pointer-events-none" : "opacity-100 translate-x-0"}
      `}
    >
      <div className="px-5 pt-4 pb-3 border-b border-neutral-800/60 flex items-start justify-between gap-3">
        <div>
          <span className={`inline-block text-[10px] px-2 py-0.5 rounded bg-neutral-800 text-neutral-400 mb-2 ${font}`}>
            {item.sectionLabel}
          </span>
          <p className={`text-neutral-100 text-sm font-semibold ${fontSemi}`}>{item.fieldLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => onGoToField(item.id)}
          className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] text-blue-300 border border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/10 transition-colors ${font}`}
        >
          Go to field
          <ArrowRight size={12} />
        </button>
      </div>

      <div className="px-5 py-3 border-b border-neutral-800/60 flex items-start gap-2.5">
        <ChatBot size={14} className="text-amber-400 shrink-0 mt-0.5" />
        <div>
          <p className={`text-[11px] text-amber-400 font-semibold mb-0.5 ${fontSemi}`}>Reviewer feedback</p>
          <p className={`text-[12px] text-amber-300/80 leading-relaxed ${font}`}>{item.feedback}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x divide-neutral-800">
        <div className="px-5 py-4">
          <p className={`text-[10px] text-neutral-500 uppercase tracking-wider mb-2 ${font}`}>When it was flagged</p>
          <div className={`text-[13px] text-neutral-400 leading-relaxed bg-neutral-900/50 rounded-lg px-3 py-2.5 min-h-[60px] ${font}`}>
            {item.baseline === undefined
              ? <span className="text-neutral-600">Not recorded for this flag.</span>
              : item.baseline || <span className="text-neutral-600">Empty.</span>}
          </div>
        </div>

        <div className="px-5 py-4 flex flex-col gap-3">
          <p className={`text-[10px] uppercase tracking-wider ${changed ? "text-green-400" : "text-neutral-500"} ${font}`}>
            {changed ? "Changed — now" : "Now (unchanged)"}
          </p>
          <div className={`text-[13px] text-neutral-100 leading-relaxed bg-neutral-900/50 rounded-lg px-3 py-2.5 min-h-[60px] ${font}`}>
            {current || <span className="text-neutral-600">Nothing saved for this field yet.</span>}
          </div>
        </div>
      </div>

      <div className="px-5 py-3 border-t border-neutral-800 flex items-center gap-3">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={!changed}
          placeholder={changed ? "Add a note for the reviewer (optional)" : "Edit the field and save it first, then reply"}
          className={`flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-[13px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 disabled:opacity-50 ${font}`}
        />
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!changed}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] transition-colors ${fontSemi} ${
            changed ? "bg-green-700 hover:bg-green-600 text-white" : "bg-neutral-800 text-neutral-600 cursor-not-allowed"
          }`}
        >
          <CheckmarkFilled size={14} />
          Reply as changed
        </button>
      </div>
    </div>
  );
}
