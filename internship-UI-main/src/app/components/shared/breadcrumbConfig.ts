import type { BreadcrumbItem } from "../sidebar/types";
import type { PageKey, UserRole } from "../sidebar/types";

const T = { label: "Tasks" };
const D = { label: "Dashboard" };
const M = { label: "RR Management" };
const A = { label: "Approvals" };
const I = { label: "Identifiers" };
const DOC = { label: "RR Document" };

const CRUMBS: Partial<Record<PageKey, BreadcrumbItem[]>> = {
  "rr-team-manager":           [{ label: "Management" }, { label: "RR Status" }],
  "release-pipeline":          [{ label: "Management" }, { label: "Release Pipeline" }],
  "analytics":                 [{ label: "Management" }, { label: "Analytics" }],
  "rr-team":                   [D, { label: "RR Status" }],
  "rr-team-dashboard":         [T, { label: "RR Dashboard" }],
  "rr-dev-team":               [D, M, { label: "Task Manager" }],
  "my-teams":                  [D, M, { label: "My Teams" }],
  "my-approvals":              [D, M, { label: "My Approvals" }],
  "rr-management":             [D, M],
  "rr-dashboard":              [T, { label: "RR Dashboard" }],
  "source-approval":           [T, A, { label: "Source Approval" }],
  "impact-approval":           [T, A, { label: "Impact Approval" }],
  "business-approval":         [T, A, { label: "Business and Retention Approval" }],
  "user-story":                [T, I, { label: "User Story ID" }],
  "feature-id":                [T, I, { label: "Feature ID" }],
  "arb-number":                [T, I, { label: "ARB Number" }],
  "use-case-number":           [T, I, { label: "Use Case Number" }],
  "ranger-policy-approval":    [T, A, { label: "Ranger Policy Approval" }],
  "rr-form":                   [T, { label: "RR Form" }],
  "rr-submission":             [T, { label: "RR Form" }],
  "rr-document-full":          [T, DOC],
  "minor-rr":                  [T, { label: "Minor RR" }],
  "bug-fix-rr":                [T, { label: "Bug Fix RR" }],
  "rr-document":               [T, DOC, { label: "Introduction" }],
  "notifications":             [{ label: "Notifications" }],
  "rr-agent":                  [T, { label: "AI Assistant" }, { label: "RR Assistant" }],
  "rr-validation":             [T, { label: "AI Assistant" }, { label: "RR Validation" }],
  "deployments":               [{ label: "Post-Deployment" }, { label: "Deployments" }],
};

export function getBreadcrumbs(
  activePage: PageKey | "",
  role: UserRole,
  activeSection: string
): BreadcrumbItem[] {
  if (!activePage) {
    if (activeSection === "tasks" && (role === "developer" || role === "pdm"))
      return [T, { label: "RR Dashboard" }];
    if (activeSection === "dashboard" && (role === "developer" || role === "pdm"))
      return [D, M, { label: "Task Manager" }];
    return [];
  }
  return CRUMBS[activePage] ?? [];
}
