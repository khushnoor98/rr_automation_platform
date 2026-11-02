import React from "react";
import {
  CheckmarkOutline,
  ChartLineData,
  Renew,
  Flag,
  DocumentAdd,
  Folder,
  InProgress,
  UserMultiple,
  Report,
  Dashboard,
  DataBase,
  IbmSecurity,
  Ai,
} from "@carbon/icons-react";
import type { SidebarContent, UserRole, RRType } from "./types";

// Process steps 1a/1b: the Use Case and (Normal RR only) its ARB are created before the RR Form,
// by either Developer or PDM, then picked from the registry on the form. Minor / Bug Fix link an
// existing parent use case instead, so they get no creation pages.
function getIdentifierChildren(role: "developer" | "pdm", rrType: RRType) {
  const compact = rrType === "minor" || rrType === "bug-fix";
  const own = role === "developer"
    ? { label: "User Story ID", page: "user-story" as const }
    : { label: "Feature ID", page: "feature-id" as const };
  return compact
    ? [own]
    : [
        own,
        { label: "Use Case Number", page: "use-case-number" as const },
        { label: "ARB Number", page: "arb-number" as const },
      ];
}

function getApprovalChildren(role: "developer" | "pdm") {
  if (role === "developer") {
    return [
      { label: "Source Approval", page: "source-approval" as const },
      { label: "Impact Approval", page: "impact-approval" as const },
    ];
  }
  return [
    { label: "Business and Retention Approval", page: "business-approval" as const },
    { label: "Ranger Policy Approval", page: "ranger-policy-approval" as const },
  ];
}

export function getSidebarContent(activeSection: string, role: UserRole, rrType: RRType = "normal"): SidebarContent {
  // ── RR Manager ────────────────────────────────────────────────────────────
  if (role === "rr-manager") {
    return {
      title: "RR Manager",
      sections: [
        {
          title: "Management",
          items: [
            { icon: <Report size={16} className="text-neutral-50" />, label: "RR Status", page: "rr-team-manager" },
            { icon: <Renew size={16} className="text-neutral-50" />,  label: "Release Pipeline", page: "release-pipeline" },
            { icon: <Ai size={16} className="text-neutral-50" />,     label: "RR Validation", page: "rr-validation" },
            { icon: <InProgress size={16} className="text-neutral-50" />, label: "Deployments", page: "deployments" },
            { icon: <ChartLineData size={16} className="text-neutral-50" />, label: "Analytics", page: "analytics" },
          ],
        },
      ],
    };
  }

  // ── Data Engineer — owns the entity-linking step after deployment ──────────
  if (role === "data-engineer") {
    return {
      title: "Data Engineer",
      sections: [
        {
          title: "Post-Deployment",
          items: [{ icon: <InProgress size={16} className="text-neutral-50" />, label: "Deployments", page: "deployments" as const }],
        },
      ],
    };
  }

  // ── RR Team / Privacy / TOPs ──────────────────────────────────────────────
  if (role === "rr-team" || role === "privacy" || role === "tops") {
    if (activeSection === "dashboard") {
      return {
        title: "Dashboard",
        sections: [
          {
            title: "RR Status",
            items: [
              { icon: <UserMultiple size={16} className="text-neutral-50" />, label: "RR Status", page: "rr-team" },
              { icon: <Renew size={16} className="text-neutral-50" />,        label: "Release Pipeline", page: "release-pipeline" as const },
              ...(role === "privacy" ? [] : [{ icon: <InProgress size={16} className="text-neutral-50" />, label: "Deployments", page: "deployments" as const }]),
            ],
          },
        ],
      };
    }
    const taskItems = [
      ...(role === "rr-team"
        ? [{ icon: <DocumentAdd size={16} className="text-neutral-50" />, label: "RR Form", page: "rr-form" as const }]
        : []),
      { icon: <Folder size={16} className="text-neutral-50" />, label: "RR Document", page: "rr-document-full" as const },
    ];
    return {
      title: "RR Task View",
      sections: [
        {
          title: "AI Assistant",
          items: [
            { icon: <Ai size={16} className="text-neutral-50" />, label: "RR Validation", page: "rr-validation" as const },
          ],
        },
        {
          title: "RR Overview",
          items: [
            { icon: <Dashboard size={16} className="text-neutral-50" />, label: "RR Dashboard", page: "rr-team-dashboard" as const },
          ],
        },
        {
          title: "Task Sections",
          items: taskItems,
        },
      ],
    };
  }

  // ── Developer / PDM ───────────────────────────────────────────────────────
  if (role === "developer" || role === "pdm") {
    const dashboardSections = [
      {
        title: "RR Management",
        items: [
          { icon: <Report size={16} className="text-neutral-50" />,      label: "Task Manager",  page: "rr-dev-team"   as const },
          { icon: <UserMultiple size={16} className="text-neutral-50" />, label: "My Teams",      page: "my-teams"      as const },
          { icon: <DataBase size={16} className="text-neutral-50" />,    label: "My Approvals",  page: "my-approvals"  as const },
          { icon: <InProgress size={16} className="text-neutral-50" />,  label: "Deployments",   page: "deployments"   as const },
        ],
      },
    ];

    if (activeSection === "dashboard") {
      return { title: "Dashboard", sections: dashboardSections };
    }

    const rrDocumentItem =
      rrType === "minor"
        ? { icon: <Folder size={16} className="text-neutral-50" />, label: "RR Document", page: "minor-rr" as const }
        : rrType === "normal"
        ? { icon: <Folder size={16} className="text-neutral-50" />, label: "RR Document", page: "rr-document-full" as const }
        : { icon: <Folder size={16} className="text-neutral-50" />, label: "RR Document", page: "bug-fix-rr" as const };

    return {
      title: "RR Task View",
      sections: [
        {
          title: "AI Assistant",
          items: [
            { icon: <Ai size={16} className="text-neutral-50" />, label: "RR Assistant", page: "rr-agent" as const },
          ],
        },
        {
          title: "RR Overview",
          items: [
            { icon: <Dashboard size={16} className="text-neutral-50" />, label: "RR Dashboard", page: "rr-dashboard" as const },
          ],
        },
        {
          title: "Task Sections",
          items: [
            {
              icon: <CheckmarkOutline size={16} className="text-neutral-50" />,
              label: "Approvals",
              hasDropdown: true,
              children: getApprovalChildren(role),
            },
            {
              icon: <Flag size={16} className="text-neutral-50" />,
              label: "Identifiers",
              hasDropdown: true,
              children: getIdentifierChildren(role, rrType),
            },
            { icon: <DocumentAdd size={16} className="text-neutral-50" />, label: "RR Form", page: "rr-form" as const },
            rrDocumentItem,
          ],
        },
      ],
    };
  }

  // ── Super Admin ───────────────────────────────────────────────────────────
  if (role === "admin") {
    return {
      title: "Super Admin",
      sections: [
        {
          title: "Overview",
          items: [
            { icon: <IbmSecurity size={16} className="text-neutral-50" />, label: "Admin Overview",   page: "admin-overview"  as const },
            { icon: <Renew size={16} className="text-neutral-50" />,       label: "Release Pipeline", page: "release-pipeline" as const },
            { icon: <Report size={16} className="text-neutral-50" />,      label: "RR Status",        page: "rr-team-manager"  as const },
            { icon: <InProgress size={16} className="text-neutral-50" />,  label: "Deployments",      page: "deployments"      as const },
          ],
        },
      ],
    };
  }

  // ── Default (no role) ─────────────────────────────────────────────────────
  return { title: "Dashboard", sections: [] };
}
