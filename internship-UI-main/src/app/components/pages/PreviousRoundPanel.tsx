import { font, fontSemi } from "../../styles/tokens";
import type { PreviousRoundItem } from "./RevisionTypes";

// Shown to a reviewer when an RR comes back after a send-back: each earlier comment next to the
// developer's answer and what the field holds now, so the change can be checked without opening the form.
export function PreviousRoundPanel({ items }: { items: PreviousRoundItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="shrink-0 border-b border-neutral-800 bg-neutral-950/40 px-5 py-4 max-h-[45%] overflow-y-auto">
      <p className={`text-neutral-100 text-sm font-semibold ${fontSemi}`}>Changes since your last review</p>
      <p className={`text-neutral-500 text-[11px] mt-0.5 mb-3 ${font}`}>
        {items.length} field{items.length === 1 ? "" : "s"} you flagged. Compare, then approve or send it back again.
      </p>
      <div className="flex flex-col gap-3">
        {items.map((it) => (
          <div key={it.key} className="rounded-lg border border-neutral-800 bg-neutral-900/50">
            <div className="px-3 py-2 border-b border-neutral-800 flex items-center gap-2">
              <span className={`text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 ${font}`}>{it.sectionLabel}</span>
              <span className={`text-[12px] text-neutral-100 ${fontSemi}`}>{it.fieldLabel}</span>
            </div>
            <div className="grid grid-cols-3 divide-x divide-neutral-800">
              <div className="px-3 py-2.5">
                <p className={`text-[10px] uppercase tracking-wider text-amber-400 mb-1 ${font}`}>You asked</p>
                <p className={`text-[12px] text-amber-200/90 leading-relaxed ${font}`}>{it.comment}</p>
              </div>
              <div className="px-3 py-2.5">
                <p className={`text-[10px] uppercase tracking-wider text-neutral-500 mb-1 ${font}`}>Developer replied</p>
                {it.response
                  ? <p className={`text-[12px] text-neutral-200 leading-relaxed ${font}`}>{it.response}</p>
                  : <p className={`text-[12px] text-neutral-600 ${font}`}>No reply given.</p>}
              </div>
              <div className="px-3 py-2.5">
                <p className={`text-[10px] uppercase tracking-wider text-green-400 mb-1 ${font}`}>Now</p>
                {it.currentValue
                  ? <p className={`text-[12px] text-neutral-50 leading-relaxed ${font}`}>{it.currentValue}</p>
                  : <p className={`text-[12px] text-neutral-600 ${font}`}>Nothing saved.</p>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
