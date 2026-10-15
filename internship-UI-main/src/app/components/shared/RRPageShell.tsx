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

import { useState, useMemo } from "react";
import { DocumentSubmitFooter } from "../pages/DocumentSubmitFooter";
import { DocumentApprovalPage } from "../pages/DocumentApprovalPage";
import { ReviewerApprovalPage } from "../pages/ReviewerApprovalPage";
import { RevisionPage } from "../pages/RevisionPage";
import { flagsToRevisions } from "../pages/RevisionTypes";
import { useRR } from "../../../hooks/useRRs";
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
}: RRPageShellProps) {
  const [submitted, setSubmitted] = useState(false);
  const [splitView, setSplitView] = useState(false);
  const [view, setView] = useState<View>("form");

  const isReviewer = mode === "reviewer";

  const { data: rrData } = useRR(rrId ?? "");

  // Build real revisions from the revise stage's persisted flags
  const revisions = useMemo(() => {
    if (!showRevisions || !rrData?.stages) return [];
    const reviseStage = rrData.stages.find((s) => s.status === "revise");
    return flagsToRevisions(reviseStage?.flags ?? {}, rrData.form_data ?? {});
  }, [showRevisions, rrData]);

  const activeStageId = reviewer?.initials === "PR" ? "privacy" : reviewer?.initials === "TP" ? "tops" : reviewer ? "rr-team" : undefined;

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
      <RevisionPage revisions={revisions} onBack={() => setView("form")} onSubmitAll={() => setSubmitted(true)} />
    ) : (
      children
    );

  const revisionsCount = !isReviewer && showRevisions && revisions.length > 0 ? revisions.length : undefined;

  return (
    <div className="flex-1 h-full flex flex-col overflow-hidden bg-[#000000]">
      <div className="flex-1 overflow-hidden">{mainContent}</div>
      <DocumentSubmitFooter
        splitView={false}
        onToggleSplitView={() => { if (!submitDisabled) { setSubmitted(true); setSplitView(true); } }}
        onSubmit={() => setSubmitted(true)}
        disabled={submitDisabled}
        submitLabel={isReviewer ? "Submit Review" : undefined}
        revisionsCount={revisionsCount}
        onFullDocument={() => setView("form")}
        onRevisions={() => setView("revisions")}
        activeView={revisionsCount !== undefined ? view : undefined}
      />
    </div>
  );
}
