import { useState } from "react";
import { ArrowLeft, Send, CheckmarkFilled } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import type { RevisionItem } from "./RevisionTypes";
import { RevisionCard } from "./RevisionCard";

interface RevisionPageProps {
  revisions: RevisionItem[];
  onBack: () => void;
  onSubmitAll: () => void;
}

export function RevisionPage({ revisions, onBack, onSubmitAll }: RevisionPageProps) {
  const [resolved, setResolved] = useState<Set<string>>(new Set());

  function handleResolved(id: string) {
    setResolved((prev) => new Set(prev).add(id));
  }

  const resolvedCount = resolved.size;
  const total = revisions.length;
  const allDone = total > 0 && resolvedCount === total;
  const pct = total > 0 ? Math.round((resolvedCount / total) * 100) : 0;

  return (
    <div className="h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        {/* Back link */}
        <button
          type="button"
          onClick={onBack}
          className={`flex items-center gap-1.5 text-[12px] text-neutral-500 hover:text-neutral-300 transition-colors mb-6 ${font}`}
        >
          <ArrowLeft size={14} />
          Back to RR Document
        </button>

        {/* Header */}
        <h1 className={`text-neutral-50 text-2xl font-semibold mb-1 ${fontSemi}`}>
          Revisions Required
        </h1>
        <p className={`text-neutral-500 text-sm mb-5 ${font}`}>
          Address the reviewer's feedback for each highlighted field
        </p>

        {/* Progress bar */}
        <div className="flex items-center gap-3 mb-8">
          <div className="flex-1 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${pct}%`, backgroundColor: "#2563eb" }}
            />
          </div>
          <span className={`text-[11px] text-neutral-400 shrink-0 ${font}`}>
            {resolvedCount} of {total} resolved
          </span>
        </div>

        {/* Completion state */}
        {allDone ? (
          <div className="border border-neutral-800 rounded-2xl bg-neutral-950 p-12 flex flex-col items-center gap-5">
            <div className="w-14 h-14 rounded-full bg-green-700 flex items-center justify-center">
              <CheckmarkFilled size={28} className="text-white" />
            </div>
            <div className="text-center">
              <p className={`text-neutral-50 text-lg font-semibold mb-1 ${fontSemi}`}>
                All Revisions Resolved
              </p>
              <p className={`text-neutral-500 text-sm ${font}`}>
                Your document is ready for resubmission.
              </p>
            </div>
            <button
              type="button"
              onClick={onSubmitAll}
              className={`flex items-center gap-2 px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm transition-colors ${fontSemi}`}
            >
              <Send size={14} />
              Submit for Review
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {revisions.map((item) => (
              <RevisionCard key={item.id} item={item} onResolved={handleResolved} />
            ))}
          </div>
        )}

        <div className="h-10" />
      </div>
    </div>
  );
}
