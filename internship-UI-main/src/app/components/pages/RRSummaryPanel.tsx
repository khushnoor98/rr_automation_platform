// RRSummaryPanel.tsx
// AI-generated RR summary + creator sign-off gate (LAKEBASE_SCHEMA.md §9-§10).
// A short searchable summary is generated, then the RR's own creator explicitly approves or
// rejects it before it becomes eligible for indexing — a lightweight gate distinct from the
// RR's real Privacy → RR Team → TOPs approval chain (this one governs searchability, not
// release). Purely wired to useSummary's hooks; no local business logic beyond a reject-reason
// draft field.

import { useState } from "react";
import { CheckmarkFilled, WarningFilled, Renew, DocumentSentiment } from "@carbon/icons-react";
import { useSummary, useGenerateSummary, useSignOffSummary } from "../../../hooks/useSummary";
import { font, fontSemi, inputClass } from "../../styles/tokens";
import type { SummaryStatus } from "../../../hooks/useSummary";

const STATUS_META: Record<SummaryStatus, { label: string; color: string; icon: React.ReactNode }> = {
  pending_signoff: { label: "Awaiting your review", color: "text-blue-400", icon: <Renew size={14} /> },
  approved:        { label: "Approved — indexed for search", color: "text-green-400", icon: <CheckmarkFilled size={14} /> },
  rejected:        { label: "Rejected", color: "text-red-400", icon: <WarningFilled size={14} /> },
  stale:           { label: "Stale — RR changed since approval", color: "text-amber-400", icon: <WarningFilled size={14} /> },
};

export function RRSummaryPanel({ rrId }: { rrId: string }) {
  const { data, isLoading } = useSummary(rrId);
  const generate = useGenerateSummary();
  const signOff = useSignOffSummary();
  const [rejecting, setRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");

  if (!rrId || isLoading) return null;

  const summary = data?.summary ?? null;
  const canSignOff = data?.can_sign_off ?? false;
  const busy = generate.isPending || signOff.isPending;

  function handleGenerate() {
    generate.mutate(rrId);
  }

  function handleApprove() {
    signOff.mutate({ rrId, decision: "approved" });
  }

  function handleReject() {
    if (!rejectionReason.trim()) return;
    signOff.mutate(
      { rrId, decision: "rejected", rejectionReason: rejectionReason.trim() },
      { onSuccess: () => { setRejecting(false); setRejectionReason(""); } }
    );
  }

  return (
    <div className="border border-neutral-800 rounded-xl overflow-hidden">
      <div className="px-3 py-2.5 border-b border-neutral-800 bg-neutral-900/50 flex items-center justify-between">
        <p className={`text-[10px] text-neutral-500 uppercase tracking-wider ${font}`}>AI Summary</p>
        {summary && (
          <span className={`flex items-center gap-1.5 text-[11px] ${STATUS_META[summary.status].color} ${font}`}>
            {STATUS_META[summary.status].icon}
            {STATUS_META[summary.status].label}
          </span>
        )}
      </div>

      <div className="px-3 py-3 flex flex-col gap-3">
        {!summary && (
          <div className="flex flex-col items-center gap-2 py-3">
            <DocumentSentiment size={20} className="text-neutral-600" />
            <p className={`text-[11px] text-neutral-500 text-center ${font}`}>
              No summary generated yet — a short summary makes this RR findable in search once approved.
            </p>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={busy}
              className={`px-3 py-1.5 rounded-lg text-xs text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 transition-colors ${font}`}
            >
              {generate.isPending ? "Generating…" : "Generate Summary"}
            </button>
          </div>
        )}

        {summary && (
          <>
            <p className={`text-[12px] text-neutral-300 leading-relaxed ${font}`}>{summary.summary_text}</p>

            {summary.status === "rejected" && summary.rejection_reason && (
              <div className="px-2.5 py-2 rounded-lg bg-red-950/20 border border-red-800/30">
                <p className={`text-[10px] text-red-400 uppercase tracking-wide mb-1 ${font}`}>Rejection reason</p>
                <p className={`text-[11px] text-neutral-300 ${font}`}>{summary.rejection_reason}</p>
              </div>
            )}

            {canSignOff && summary.status === "pending_signoff" && !rejecting && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleApprove}
                  disabled={busy}
                  className={`flex-1 px-3 py-1.5 rounded-lg text-xs text-white bg-green-600 hover:bg-green-500 disabled:opacity-50 transition-colors ${font}`}
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => setRejecting(true)}
                  disabled={busy}
                  className={`flex-1 px-3 py-1.5 rounded-lg text-xs text-neutral-300 border border-neutral-700 hover:bg-neutral-800 disabled:opacity-50 transition-colors ${font}`}
                >
                  Reject
                </button>
              </div>
            )}

            {canSignOff && summary.status === "pending_signoff" && rejecting && (
              <div className="flex flex-col gap-2">
                <textarea
                  className={`${inputClass} min-h-[60px]`}
                  placeholder="Why doesn't this summary read right?"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReject}
                    disabled={busy || !rejectionReason.trim()}
                    className={`flex-1 px-3 py-1.5 rounded-lg text-xs text-white bg-red-600 hover:bg-red-500 disabled:opacity-50 transition-colors ${font}`}
                  >
                    {signOff.isPending ? "Rejecting…" : "Confirm Reject"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setRejecting(false); setRejectionReason(""); }}
                    className={`px-3 py-1.5 rounded-lg text-xs text-neutral-400 hover:bg-neutral-800 transition-colors ${font}`}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {(summary.status === "stale" || summary.status === "rejected") && canSignOff && (
              <button
                type="button"
                onClick={handleGenerate}
                disabled={busy}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-neutral-300 border border-neutral-700 hover:bg-neutral-800 disabled:opacity-50 transition-colors ${font}`}
              >
                <Renew size={12} />
                {generate.isPending ? "Regenerating…" : "Regenerate"}
              </button>
            )}

            {!canSignOff && summary.status === "pending_signoff" && (
              <p className={`text-[11px] text-neutral-600 ${font}`}>
                Waiting on the RR's creator to review this summary.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
