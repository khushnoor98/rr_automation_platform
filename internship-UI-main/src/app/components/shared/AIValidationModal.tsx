// AIValidationModal.tsx
// Shared modal shown when an RR-team reviewer clicks "Validate with AI" on the
// RR Form or RR Document review pages. Purely presentational — it just renders
// whatever ValidationCheck[] it's given; see validation.ts for how those are
// produced today (a local heuristic, easy to swap for a real backend/LLM call).

import { Renew, Close } from "@carbon/icons-react";
import type { ValidationResult } from "../../../lib/rrAgentClient";
import { font, fontSemi } from "../../styles/tokens";

/** "skipped" is an optional field left empty: neither a pass nor a problem. */
export type ValidationStatus = "pass" | "warning" | "fail" | "skipped";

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
  skipped: "bg-neutral-500",
};

const STATUS_CARD: Record<ValidationStatus, string> = {
  pass: "border-green-900/40 bg-green-500/5",
  warning: "border-amber-900/40 bg-amber-500/5",
  fail: "border-red-900/40 bg-red-500/5",
  skipped: "border-neutral-800 bg-neutral-900/50",
};

export function AIValidationModal({
  open,
  onClose,
  checks,
  title = "AI Validation Results",
  ai,
}: {
  open: boolean;
  onClose: () => void;
  checks: ValidationCheck[];
  title?: string;
  /** The agent's audit of the whole saved RR, shown under the field checks. */
  ai?: { result: ValidationResult | null; loading: boolean; error: string | null };
}) {
  if (!open) return null;

  const passed = checks.filter((c) => c.status === "pass").length;
  const warnings = checks.filter((c) => c.status === "warning").length;
  const failed = checks.filter((c) => c.status === "fail").length;
  const skipped = checks.filter((c) => c.status === "skipped").length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl flex flex-col max-h-[90vh]"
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
          {skipped > 0 && (
            <span className="flex items-center gap-1.5 text-[13px] text-neutral-400">
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-500" />
              {skipped} not provided
            </span>
          )}
        </div>

        {/* Checks and the AI review share one scroll area, so neither squeezes the other */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="px-5 py-3 flex flex-col gap-2">
          <p className={`text-[11px] uppercase tracking-wide text-neutral-500 ${font}`}>Field checks ({checks.length})</p>
          {checks.length === 0 ? (
            <p className={`text-neutral-500 text-sm py-6 text-center ${font}`}>
              Nothing to validate here yet.
            </p>
          ) : (
            checks.map((c) => (
              <div key={c.id} className={`rounded-xl border px-4 py-2.5 ${STATUS_CARD[c.status]}`}>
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

        {/* AI review */}
        {ai && (
          <div className="border-t border-neutral-800 px-5 py-3">
            <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-2 ${font}`}>AI review of the whole RR</p>
            {ai.loading && <p className={`text-[12px] text-neutral-400 ${font}`}>Reviewing the saved RR…</p>}
            {ai.error && <p className={`text-[12px] text-amber-400 ${font}`}>{ai.error}</p>}
            {ai.result && (
              <div className="flex flex-col gap-2">
                <p className={`text-[12px] text-neutral-200 ${font}`}>
                  {ai.result.reply}{" "}
                  <span className={`text-blue-300 ${fontSemi}`}>
                    ({ai.result.recommendation === "approve" ? "Looks ready to approve" : ai.result.recommendation === "reject" ? "Recommend rejecting" : "Recommend requesting changes"})
                  </span>
                </p>
                {[...ai.result.findings]
                  .sort((a, b) => ["blocker", "warning", "info"].indexOf(a.severity) - ["blocker", "warning", "info"].indexOf(b.severity))
                  .map((f, i) => (
                    <div
                      key={i}
                      className={`rounded-lg border px-3 py-2 ${f.severity === "blocker" ? STATUS_CARD.fail : f.severity === "warning" ? STATUS_CARD.warning : "border-neutral-800 bg-neutral-900/50"}`}
                    >
                      <p className={`text-[11px] text-neutral-500 ${font}`}>{f.severity} · {f.page} · {f.field}</p>
                      <p className={`text-[12px] text-neutral-300 mt-0.5 ${font}`}>{f.message}</p>
                    </div>
                  ))}
              </div>
            )}
          </div>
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
