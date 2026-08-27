// AIValidationModal.tsx
// Shared modal shown when an RR-team reviewer clicks "Validate with AI" on the
// RR Form or RR Document review pages. Purely presentational — it just renders
// whatever ValidationCheck[] it's given; see validation.ts for how those are
// produced today (a local heuristic, easy to swap for a real backend/LLM call).

import { Renew, Close } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";

export type ValidationStatus = "pass" | "warning" | "fail";

export interface ValidationCheck {
  id: string;
  label: string;
  detail: string;
  status: ValidationStatus;
}

const STATUS_DOT: Record<ValidationStatus, string> = {
  pass: "bg-green-400",
  warning: "bg-amber-400",
  fail: "bg-red-400",
};

const STATUS_CARD: Record<ValidationStatus, string> = {
  pass: "border-green-900/40 bg-green-500/5",
  warning: "border-amber-900/40 bg-amber-500/5",
  fail: "border-red-900/40 bg-red-500/5",
};

export function AIValidationModal({
  open,
  onClose,
  checks,
  title = "AI Validation Results",
}: {
  open: boolean;
  onClose: () => void;
  checks: ValidationCheck[];
  title?: string;
}) {
  if (!open) return null;

  const passed = checks.filter((c) => c.status === "pass").length;
  const warnings = checks.filter((c) => c.status === "warning").length;
  const failed = checks.filter((c) => c.status === "fail").length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Renew size={16} className="text-blue-400 shrink-0" />
            <h2 className={`text-neutral-50 text-[15px] truncate ${fontSemi}`}>{title}</h2>
          </div>
          <button onClick={onClose} className="text-neutral-500 hover:text-neutral-200 transition-colors shrink-0">
            <Close size={16} />
          </button>
        </div>

        {/* Summary */}
        <div className="flex items-center gap-4 px-5 py-3 border-b border-neutral-800 shrink-0">
          <span className="flex items-center gap-1.5 text-[13px] text-green-400">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
            {passed} passed
          </span>
          {warnings > 0 && (
            <span className="flex items-center gap-1.5 text-[13px] text-amber-400">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              {warnings} warning{warnings === 1 ? "" : "s"}
            </span>
          )}
          {failed > 0 && (
            <span className="flex items-center gap-1.5 text-[13px] text-red-400">
              <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
              {failed} issue{failed === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {/* Checks */}
        <div className="flex-1 overflow-y-auto px-5 py-3 flex flex-col gap-2">
          {checks.length === 0 ? (
            <p className={`text-neutral-500 text-sm py-6 text-center ${font}`}>
              Nothing to validate here yet.
            </p>
          ) : (
            checks.map((c) => (
              <div key={c.id} className={`rounded-xl border px-4 py-3 ${STATUS_CARD[c.status]}`}>
                <div className="flex items-start gap-2">
                  <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${STATUS_DOT[c.status]}`} />
                  <div className="min-w-0">
                    <p className={`text-[13px] text-neutral-50 ${fontSemi}`}>{c.label}</p>
                    <p className={`text-[12px] text-neutral-400 mt-0.5 ${font}`}>{c.detail}</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-4 border-t border-neutral-800 shrink-0">
          <button
            onClick={onClose}
            className={`px-5 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 transition-colors ${font}`}
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
