// RRPageShell.tsx
// Shared shell that handles the lifecycle common to all RR document pages:
// form-only → split-view → full approval screen.
// When showRevisions is true (developer mode), the footer gains Full Document
// and Revisions nav buttons; the revisions view shows the actual flagged fields
// from the reviewer's stage record rather than dummy data.
//
// KNOWN GAP (2026-09-21): DocumentSubmitFooter's "Submit for Review" button below only
// flips local `submitted` state to show the read-only approval-tracking view (below) — it
// never calls the backend. On RRFormPage specifically, this now sits alongside a real
// submit action (RRFormPage's own "Submit to RR Team" button, which calls POST
// /rrs/:id/submit), so this one is misleading there. Not fixed yet — used by 3 other pages
// too (BugFixRRPage, MinorRRPage, RRDocumentFullPage), so needs a wider look before
// relabeling/removing rather than a quick patch here.

import { useState, useMemo, useEffect } from "react";
import { RRSideRail } from "./RRSideRail";
import { RevisionFocusProvider, takePendingFocus } from "./revisionFocus";
import { DocumentSubmitFooter } from "../pages/DocumentSubmitFooter";
import { DocumentApprovalPage } from "../pages/DocumentApprovalPage";
import { ReviewerApprovalPage } from "../pages/ReviewerApprovalPage";
import { RevisionPage } from "../pages/RevisionPage";
import { flagsToRevisions, previousRound } from "../pages/RevisionTypes";
import { PreviousRoundPanel } from "../pages/PreviousRoundPanel";
import { useRR, useResubmit } from "../../../hooks/useRRs";
import type { DocumentSubmissionSummary } from "../pages/DocumentApprovalPage";
import type { ApprovalStage } from "../pages/RRApprovalTypes";

type View = "form" | "revisions";

interface RRPageShellProps {
  stages: ApprovalStage[];
  summary: DocumentSubmissionSummary;
  children: React.ReactNode;
  mode?: "reviewer";
  reviewer?: { name: string; initials: string };
  flagCount?: number;
  flags?: Record<string, string>;
  showRevisions?: boolean;
  rrId?: string;
  submitDisabled?: boolean;
  /** The page has its own submit action, so the footer's is dropped (kept while revisions are pending, where it opens them). */
  hideSubmit?: boolean;
}

export function RRPageShell({
  stages,
  summary,
  children,
  mode,
  reviewer,
  flagCount = 0,
  flags,
  showRevisions = false,
  rrId,
  submitDisabled = false,
  hideSubmit = false,
}: RRPageShellProps) {
  const [submitted, setSubmitted] = useState(false);
  const [splitView, setSplitView] = useState(false);
  const [view, setView] = useState<View>("form");
  // a notification click can send the developer straight to one flagged field
  const [focusKey, setFocusKey] = useState<string | undefined>(() => (rrId ? takePendingFocus(rrId) : undefined));

  const isReviewer = mode === "reviewer";

  const { data: rrData } = useRR(rrId ?? "");
  const resubmit = useResubmit();

  // Build real revisions from the revise stage's persisted flags
  const revisions = useMemo(() => {
    if (!showRevisions || !rrData?.stages) return [];
    const reviseStage = rrData.stages.find((s) => s.status === "revise");
    return flagsToRevisions(reviseStage?.flags ?? {}, rrData as unknown as Record<string, unknown>, reviseStage?.snapshot);
  }, [showRevisions, rrData]);

  // The replies the developer has given to this send-back. Kept here (and in the browser) because the Revisions
  // screen is closed whenever they go to a field to fix it; a new send-back is a new round, so it starts empty.
  const reviseUpdatedAt = rrData?.stages?.find((s) => s.status === "revise")?.updated_at;
  const repliesKey = rrId && reviseUpdatedAt != null ? `rr_revision_replies:${rrId}:${reviseUpdatedAt}` : null;
  const [replies, setReplies] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!repliesKey) { setReplies({}); return; }
    try { setReplies(JSON.parse(localStorage.getItem(repliesKey) ?? "{}")); } catch { setReplies({}); }
  }, [repliesKey]);
  function addReply(id: string, response: string) {
    setReplies((prev) => {
      const next = { ...prev, [id]: response };
      if (repliesKey) { try { localStorage.setItem(repliesKey, JSON.stringify(next)); } catch { /* the reply just won't survive leaving the page */ } }
      return next;
    });
  }

  // Only the developer sees the reviewer's flags on the form, and only while the RR is sent back.
  const flagged = useMemo(
    () => (!isReviewer && showRevisions ? Object.fromEntries(revisions.map((r) => [r.id, r.feedback])) : {}),
    [isReviewer, showRevisions, revisions],
  );

  // the RR Form review passes no `reviewer`, and only the RR Team reviews the form, so reviewer mode alone means rr-team
  const activeStageId = reviewer?.initials === "PR" ? "privacy" : reviewer?.initials === "TP" ? "tops" : reviewer || isReviewer ? "rr-team" : undefined;

  // A reviewer opening an RR that came back after a send-back sees their earlier flags beside the
  // developer's replies and the fields' present values, above the form they are about to review.
  const reviewerStage = isReviewer && activeStageId ? rrData?.stages.find((s) => s.stage_id === activeStageId) : undefined;
  const round = reviewerStage?.status === "reviewing"
    ? previousRound(reviewerStage.flags ?? {}, reviewerStage.responses ?? {}, rrData as unknown as Record<string, unknown>)
    : [];

  const approvalPage = isReviewer ? (
    <ReviewerApprovalPage flagCount={flagCount} flags={flags} reviewer={reviewer} onRevise={() => setSubmitted(false)} rrId={rrId} />
  ) : (
    <DocumentApprovalPage stages={stages} summary={summary} onRevise={() => setSubmitted(false)} rrId={rrId} activeStageId={activeStageId} />
  );

  if (submitted && splitView) {
    return (
      <div className="flex-1 h-full flex overflow-hidden bg-[#000000]">
        <div className="w-1/2 flex flex-col border-r border-neutral-800 overflow-hidden">
          {children}
        </div>
        <div className="w-1/2 flex flex-col overflow-hidden">{approvalPage}</div>
      </div>
    );
  }

  if (submitted) return approvalPage;

  const mainContent =
    view === "revisions" ? (
      <RevisionPage
        revisions={revisions}
        resolved={replies}
        onResolve={addReply}
        onBack={() => setView("form")}
        onGoToField={(key) => { setFocusKey(key); setView("form"); }}
        submitting={resubmit.isPending}
        error={(resubmit.error as Error | null)?.message ?? null}
        onSubmitAll={(responses) => {
          if (!rrId) { setSubmitted(true); return; }
          // the real hand-off: the stage goes back to the reviewer with the developer's answers
          resubmit.mutate({ rrId, responses }, { onSuccess: () => { setView("form"); setSubmitted(true); } });
        }}
      />
    ) : (
      children
    );

  const revisionsCount = !isReviewer && showRevisions && revisions.length > 0 ? revisions.length : undefined;

  return (
    <div className="flex-1 h-full flex flex-col overflow-hidden bg-[#000000]">
      <PreviousRoundPanel items={round} />
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 overflow-hidden">
          <RevisionFocusProvider value={{ flagged, focusKey }}>{mainContent}</RevisionFocusProvider>
        </div>
        {rrId && <RRSideRail rrId={rrId} asStage={activeStageId} />}
      </div>
      <DocumentSubmitFooter
        splitView={false}
        onToggleSplitView={() => { if (!submitDisabled) { setSubmitted(true); setSplitView(true); } }}
        // with changes still requested, the footer sends the developer to answer them first
        onSubmit={() => (revisionsCount ? setView("revisions") : setSubmitted(true))}
        disabled={submitDisabled}
        hideSubmit={hideSubmit && !revisionsCount}
        submitLabel={isReviewer ? "Submit Review" : undefined}
        revisionsCount={revisionsCount}
        onFullDocument={() => setView("form")}
        onRevisions={() => setView("revisions")}
        activeView={revisionsCount !== undefined ? view : undefined}
      />
    </div>
  );
}
