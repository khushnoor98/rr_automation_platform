// RRApprovalTypes.ts
// Shared types, constants, and revision messages for the RR Approval flow.
// Consumed by: RRApprovalPage, ApprovalStatusBar, ApprovalSummaryPanel, ApprovalChatBox

export type ApprovalStatus = "pending" | "reviewing" | "approved" | "revise";

export interface ApprovalStage {
  id: string;
  team: string;
  initials: string;
  color: string; // Tailwind bg+text classes for the avatar
}

export interface ChatMessage {
  id: string | number;
  from: "team" | "you";
  stageId: string;
  text: string;
  timestamp: string;
}

// ── Stage definitions (sequential) ───────────────────────────────────────────

const PRIVACY: ApprovalStage = { id: "privacy",  team: "Privacy Team", initials: "PR", color: "bg-purple-700 text-white" };
const RR_TEAM: ApprovalStage = { id: "rr-team",  team: "RR Team",      initials: "RR", color: "bg-blue-700 text-white"   };
const TOPS:    ApprovalStage = { id: "tops",      team: "TOPs Team",    initials: "TP", color: "bg-orange-700 text-white" };

export const STAGES:                ApprovalStage[] = [PRIVACY, RR_TEAM, TOPS];
export const RR_DOCUMENT_STAGES:    ApprovalStage[] = [RR_TEAM];
export const STAGES_TOPS_REGULATED: ApprovalStage[] = [PRIVACY, TOPS, RR_TEAM];

// ── TOPs deployment fields required before approval ───────────────────────────

export interface TopsDeploymentInfo {
  crNumber: string;
  crExecutor: string;
  crPresentationDate: string;
  plannedDeployment: string;
}

export function topsInfoFilled(info: TopsDeploymentInfo): boolean {
  return !!(info.crNumber && info.crExecutor && info.crPresentationDate && info.plannedDeployment);
}

// ── Per-stage revision messages injected into chat when status → "revise" ────

export const REVISION_MESSAGES: Record<string, string> = {
  "rr-team":
    "The task classification appears incorrect for this change scope. Please review the task type and ensure the area path maps to the correct release stream, then resubmit.",
  privacy:
    "A Data Privacy Impact Assessment is required for changes that touch customer data fields. Please complete the DPIA section and resubmit.",
  tops:
    "The deployment type justification is insufficient. Hybrid deployments require documented rollback steps and an approved change window. Please update and resubmit.",
};
