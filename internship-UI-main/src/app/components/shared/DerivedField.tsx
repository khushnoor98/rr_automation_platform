import type { ReactNode } from "react";
import { font } from "../../styles/tokens";

// A read-only value the portal derived from other data it holds (not typed in, not a placeholder).
// `source` says where it came from; `empty` is shown when there is nothing to derive from yet.
export function DerivedField({ source, empty, children }: { source: string; empty?: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-neutral-800 bg-neutral-900/60 px-3 py-2.5">
      {children ?? <p className={`text-[13px] text-neutral-600 ${font}`}>{empty}</p>}
      <p className={`mt-1.5 text-[10px] uppercase tracking-wide text-neutral-600 ${font}`}>From: {source}</p>
    </div>
  );
}

const STATUS_CLS: Record<string, string> = {
  approved: "text-green-400 bg-green-400/10",
  pending: "text-yellow-400 bg-yellow-400/10",
  reviewing: "text-blue-400 bg-blue-400/10",
  denied: "text-red-400 bg-red-400/10",
  rejected: "text-red-400 bg-red-400/10",
};

export function StatusChip({ status }: { status: string }) {
  return (
    <span className={`text-[11px] px-2 py-0.5 rounded ${STATUS_CLS[status.toLowerCase()] ?? "text-neutral-400 bg-neutral-800"} ${font}`}>
      {status}
    </span>
  );
}
