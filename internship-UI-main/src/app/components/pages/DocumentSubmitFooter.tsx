// DocumentSubmitFooter.tsx
//
// Sticky submit footer rendered at the bottom of RR document pages.
// When revisionsCount is provided (developer mode with pending revisions), renders
// Full Document and Revisions nav buttons on the left. activeView controls which
// button gets the white "selected" outline.
//
// Design principles:
//  - SoC: pure presentational component; no approval state owned here
//  - OCP: accepts generic labels/callbacks; callers decide the action

import { Send, SidePanelOpen, SidePanelClose, Document, WarningFilled } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";

export interface DocumentSubmitFooterProps {
  splitView: boolean;
  onToggleSplitView: () => void;
  onSubmit: () => void;
  disabled?: boolean;
  /** Drop the submit button, for pages that carry their own submit action. */
  hideSubmit?: boolean;
  submitLabel?: string;
  revisionsCount?: number;
  onFullDocument?: () => void;
  onRevisions?: () => void;
  /** Which left-side tab is currently active — drives the white selected outline */
  activeView?: "form" | "revisions";
}

const tabBase = `flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px] border bg-neutral-900 transition-colors`;
const tabInactive = `border-neutral-700 text-neutral-400 hover:border-neutral-500 hover:text-neutral-200`;
const tabActive = `border-white text-neutral-100`;

export function DocumentSubmitFooter({
  splitView,
  onToggleSplitView,
  onSubmit,
  disabled = false,
  hideSubmit = false,
  submitLabel = "Submit for Review",
  revisionsCount,
  onFullDocument,
  onRevisions,
  activeView,
}: DocumentSubmitFooterProps) {
  const hasRevisions = revisionsCount !== undefined;

  return (
    <div className="shrink-0 border-t border-neutral-800 bg-neutral-950/80 px-6 py-3 flex items-center gap-2">
      {/* Left: revision nav buttons (developer mode only) */}
      {hasRevisions ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onFullDocument}
            className={`${tabBase} ${font} ${activeView === "form" ? tabActive : tabInactive}`}
          >
            <Document size={14} />
            <span className="hidden sm:inline">Full Document</span>
          </button>
          <button
            type="button"
            onClick={onRevisions}
            className={`${tabBase} ${font} ${activeView === "revisions" ? tabActive : tabInactive}`}
          >
            <WarningFilled size={14} />
            <span className="hidden sm:inline">Revisions</span>
            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-600 text-white text-[10px] font-semibold leading-none">
              {revisionsCount}
            </span>
          </button>
        </div>
      ) : (
        !hideSubmit && (
          <p className={`text-[11px] text-neutral-600 hidden sm:block ${font}`}>
            When ready, submit your document for review.
          </p>
        )
      )}

      {/* Right: split-view toggle + submit */}
      <div className="flex items-center gap-2 ml-auto">
        <button
          type="button"
          onClick={onToggleSplitView}
          title={splitView ? "Exit split view" : "Side-by-side: form + chat"}
          className={`
            flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px]
            border transition-colors ${font}
            ${splitView
              ? "bg-blue-950/40 border-blue-700/50 text-blue-300 hover:bg-blue-950/60"
              : "bg-neutral-900 border-neutral-700 text-neutral-400 hover:border-neutral-500 hover:text-neutral-200"}
          `}
        >
          {splitView ? <SidePanelClose size={14} /> : <SidePanelOpen size={14} />}
          <span className="hidden sm:inline">
            {splitView ? "Exit split view" : "Side by side"}
          </span>
        </button>

        {!hideSubmit && (
          <button
            type="button"
            onClick={onSubmit}
            disabled={disabled}
            className={`
              flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium
              transition-colors ${fontSemi}
              ${disabled
                ? "bg-neutral-800 text-neutral-600 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-500 text-white"}
            `}
          >
            <Send size={14} />
            {submitLabel}
          </button>
        )}
      </div>
    </div>
  );
}
