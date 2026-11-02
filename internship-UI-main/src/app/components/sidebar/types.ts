export type UserRole = "developer" | "pdm" | "rr-manager" | "rr-team" | "privacy" | "tops" | "admin" | "data-engineer" | null;

export type RRType = "normal" | "minor" | "bug-fix";

/** All valid page identifiers routed by App.tsx PageContent. */
export type PageKey =
  | "source-approval"
  | "rr-document"
  | "rr-document-full"
  | "minor-rr"
  | "rr-management"
  | "release-pipeline"
  | "rr-team-manager"
  | "rr-team"
  | "rr-dev-team"
  | "feature-id"
  | "user-story"
  | "bug-fix-rr"
  | "rr-form"
  | "rr-submission"
  | "rr-dashboard"
  | "rr-team-dashboard"
  | "my-teams"
  | "my-approvals"
  | "business-approval"
  | "impact-approval"
  | "arb-number"
  | "use-case-number"
  | "ranger-policy-approval"
  | "admin-overview"
  | "notifications"
  | "rr-agent"
  | "rr-validation"
  | "deployments"
  | "analytics";

export interface MenuItem {
  icon?: React.ReactNode;
  label: string;
  hasDropdown?: boolean;
  isActive?: boolean;
  page?: PageKey;
children?: MenuItem[];
}

export interface MenuSection {
  title: string;
  items: MenuItem[];
}

export interface SidebarContent {
  title: string;
  sections: MenuSection[];
}

export interface BreadcrumbItem {
  label: string;
}
