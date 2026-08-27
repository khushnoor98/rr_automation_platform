import { Time } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import type { Checkpoint, ContextUsage } from "../../../lib/agentTypes";

interface ContextBudgetRailProps {
  contextUsage: ContextUsage | null;
  checkpoints: Checkpoint[];
  onRestore: (id: string) => void;
  onToggleAutoCompact: () => void;
}

const KIND_STYLES: Record<Checkpoint["kind"], string> = {
  agent:  "bg-blue-900/40 text-blue-400 border-blue-800/40",
  edit:   "bg-amber-900/40 text-amber-400 border-amber-800/40",
  accept: "bg-green-900/40 text-green-400 border-green-800/40",
};
const KIND_LABEL: Record<Checkpoint["kind"], string> = {
  agent: "agent", edit: "edit", accept: "accept",
};

function formatTime(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function ContextBudgetRail({ contextUsage, checkpoints, onRestore, onToggleAutoCompact }: ContextBudgetRailProps) {
  const active = contextUsage?.activePct ?? 0;
  const compacted = contextUsage?.compactedPct ?? 0;
  const total = Math.round(active + compacted);

  return (
    <aside className={`w-[308px] border-l border-neutral-800 bg-[#000000] flex flex-col shrink-0 overflow-hidden ${font}`}>
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-neutral-800 shrink-0">
        <h3 className={`text-neutral-100 text-[13px] ${fontSemi}`}>Context budget</h3>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {/* Meter */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-950 p-3">
          <div className="flex items-baseline gap-1.5 mb-2">
            <span className={`text-xl text-neutral-100 ${fontSemi}`}>{total}%</span>
            <span className="text-[10.5px] text-neutral-500">of window in use</span>
          </div>
          <div className="h-2 rounded-full overflow-hidden flex bg-neutral-900 mb-2">
            <div className="bg-blue-600 transition-all duration-500" style={{ width: `${active}%` }} />
            <div className="bg-neutral-600 transition-all duration-500" style={{ width: `${compacted}%` }} />
          </div>
          <div className="flex gap-4 text-[10px] text-neutral-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
              Active {Math.round(active)}%
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-neutral-600 inline-block" />
              {compacted > 0 ? `Compacted ${Math.round(compacted)}%` : "Not compacting"}
            </span>
          </div>
        </div>

        {/* Auto-compact toggle — folds older turns once the transcript grows (M3) */}
        <div className="flex items-center justify-between py-0.5">
          <div>
            <p className="text-neutral-300 text-xs">Auto-compact older turns</p>
            <p className="text-neutral-600 text-[10px]">folds older turns into a checkpoint summary</p>
          </div>
          <button
            type="button"
            onClick={onToggleAutoCompact}
            aria-pressed={contextUsage?.autoCompact !== false}
            className={`w-9 h-5 rounded-full transition-colors ${
              contextUsage?.autoCompact !== false ? "bg-blue-600" : "bg-neutral-700"
            } flex items-center px-0.5`}
          >
            <div
              className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                contextUsage?.autoCompact !== false ? "translate-x-4" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Checkpoints */}
        {checkpoints.length > 0 && (
          <div>
            <h4 className="text-[11px] text-neutral-500 uppercase tracking-wide mb-2">Checkpoints</h4>
            <div className="space-y-2">
              {checkpoints.map((cp, i) => (
                <div
                  key={cp.id}
                  className={`rounded-lg border border-neutral-800 bg-neutral-950 p-2.5 ${
                    cp.compacted ? "opacity-50" : ""
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded border ${KIND_STYLES[cp.kind]}`}
                    >
                      {KIND_LABEL[cp.kind]}
                    </span>
                    <span className={`text-neutral-200 text-xs flex-1 ${i === 0 ? fontSemi : ""}`}>
                      {cp.label}
                    </span>
                    {i === 0 && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400">
                        current
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-neutral-600 text-[10px]">
                      <Time size={10} />
                      {formatTime(cp.createdAt)}
                      {cp.compacted && " · compacted"}
                    </span>
                    {i > 0 && (
                      <button
                        onClick={() => onRestore(cp.id)}
                        className="text-neutral-400 hover:text-neutral-200 text-[10px] transition-colors"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
