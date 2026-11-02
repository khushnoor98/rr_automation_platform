import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../lib/auth";
import { LoginScreen, CREDENTIALS } from "./components/pages/LoginScreen";
import { useTeams, useCreateTeam, useDeleteTeam, toSavedTeam } from "../hooks/useTeams";
import { useRR, useCreateRR } from "../hooks/useRRs";
import { Locked } from "@carbon/icons-react";
import { IconNavigation } from "./components/sidebar/IconNavigation";
import { DetailSidebar } from "./components/sidebar/DetailSidebar";
import type { UserRole, RRType, PageKey } from "./components/sidebar/types";
import { font } from "./styles/tokens";
import { Breadcrumb } from "./components/shared/Breadcrumb";
import { getBreadcrumbs } from "./components/shared/breadcrumbConfig";

// Page imports
import { SourceApprovalPage } from "./components/pages/SourceApprovalPage";
import { RRDocumentPage } from "./components/pages/RRDocumentPage";
import { RRDocumentFullPage } from "./components/pages/RRDocumentFullPage";
import { MinorRRPage } from "./components/pages/MinorRRPage";
import { RRManagementPage } from "./components/pages/RRManagementPage";
import { ReleasePipelinePage } from "./components/pages/ReleasePipelinePage";
import { AnalyticsPage } from "./components/pages/AnalyticsPage";
import { RRTeamManagerPage } from "./components/pages/RRTeamManagerPage";
import { RRTeamPage } from "./components/pages/RRTeamPage";
import { RRDevTeamPage } from "./components/pages/RRDevTeamPage";
import { FeatureIDPage } from "./components/pages/FeatureIDPage";
import { UserStoryPage } from "./components/pages/UserStoryPage";
import { RRFormPage } from "./components/pages/RRFormPage";
import { RRDashboardPage } from "./components/pages/RRDashboardPage";
import type { SavedTeam } from "./components/pages/RRDashboardPage";
import { BugFixRRPage } from "./components/pages/BugFixRRPage";
import { MyTeamsPage } from "./components/pages/MyTeamsPage";
import { MyApprovalsPage } from "./components/pages/MyApprovalsPage";
import { BusinessApprovalPage } from "./components/pages/BusinessApprovalPage";
import { ImpactApprovalPage } from "./components/pages/ImpactApprovalPage";
import { ARBNumberPage } from "./components/pages/ARBNumberPage";
import { UseCaseNumberPage } from "./components/pages/UseCaseNumberPage";
import { RangerPolicyApprovalPage } from "./components/pages/RangerPolicyApprovalPage";
import { SuperAdminPage } from "./components/pages/SuperAdminPage";
import { DeploymentsPage } from "./components/pages/DeploymentsPage";
import { apiFetch } from "../lib/api";
import { isRRFormField } from "./components/pages/RevisionTypes";
import { setPendingFocus } from "./components/shared/revisionFocus";
import type { Notif } from "../hooks/useNotifications";
import type { ServerRR } from "../hooks/useRRs";
import { NotificationsPage } from "./components/pages/NotificationsPage";
import { useNotifications } from "../hooks/useNotifications";
import { RRAgentPage } from "./components/pages/RRAgentPage";
import { ValidationAssistantView } from "./components/agent/ValidationAssistantView";

// ── Page registry ──────────────────────────────────────────────────────────────
// PageContent maps typed PageKey values to components. TypeScript will produce
// an exhaustiveness error (via the `never` default branch) if a new PageKey is
// added to types.ts without a corresponding case here.

function LockedDocumentPlaceholder() {
  return (
    <div className={`flex-1 flex flex-col items-center justify-center gap-3 text-center px-4 bg-neutral-950 ${font}`}>
      <div className="w-12 h-12 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center">
        <Locked size={22} className="text-neutral-500" />
      </div>
      <p className="text-neutral-200 text-base font-semibold">Document locked</p>
      <p className="text-neutral-500 text-sm max-w-xs leading-relaxed">
        The RR document cannot be edited until the RR Form has been submitted and approved by the RR Team.
      </p>
    </div>
  );
}

function PageContent({
  activePage,
  role,
  rrType,
  onNavigate,
  onOpenRR,
  openRRId,
  rrTeamApproved,
  onChooseRR,
  onNewRR,
  onAgentNewRR,
  onOpenThread,
  onOpenNotification,
}: {
  activePage: PageKey | "";
  role: UserRole;
  rrType: RRType;
  onNavigate: (page: PageKey) => void;
  onOpenRR: (id: string) => void;
  openRRId?: string;
  rrTeamApproved: boolean;
  onChooseRR: () => void;
  onNewRR: () => void;
  // Distinct from onNewRR: creates the RR and stays on the assistant, instead of
  // clearing openRRId and bouncing to the dashboard (which hid the chat entirely).
  onAgentNewRR: () => void;
  onOpenThread: (id: string) => void;
  onOpenNotification: (n: Notif) => void;
}) {
  // Empty string means no page selected yet — show placeholder.
  if (!activePage) {
    return (
      <div className={`flex-1 flex items-center justify-center text-neutral-500 text-sm ${font}`}>
        Select a section from the sidebar
      </div>
    );
  }

  switch (activePage) {
    case "source-approval":
      return <SourceApprovalPage rrId={openRRId} />;

    case "rr-document":
      return <RRDocumentPage section="introduction" />;

    case "rr-document-full": {
      const isReviewer = role === "rr-team" || role === "privacy" || role === "tops";
      if (!isReviewer && !rrTeamApproved) return <LockedDocumentPlaceholder />;
      const reviewer =
        role === "privacy" ? { name: "Privacy Team", initials: "PR" } :
        role === "tops"    ? { name: "TOPs Team",    initials: "TP" } :
                             { name: "RR Team",      initials: "RR" };
      return <RRDocumentFullPage mode={isReviewer ? "reviewer" : undefined} reviewer={isReviewer ? reviewer : undefined} rrId={openRRId} />;
    }

    case "minor-rr": {
      const isReviewer = role === "rr-team" || role === "privacy" || role === "tops";
      if (!isReviewer && !rrTeamApproved) return <LockedDocumentPlaceholder />;
      const reviewer = role === "privacy" ? { name: "Privacy Team", initials: "PR" } : role === "tops" ? { name: "TOPs Team", initials: "TP" } : { name: "RR Team", initials: "RR" };
      return <MinorRRPage rrId={openRRId} mode={isReviewer ? "reviewer" : undefined} reviewer={isReviewer ? reviewer : undefined} />;
    }

    case "rr-management":
      return <RRManagementPage onNavigate={onNavigate} />;

    case "release-pipeline":
      return <ReleasePipelinePage onRRClick={onOpenRR} />;

    case "rr-team-manager":
      return <RRTeamManagerPage onRRClick={onOpenRR} />;

    case "rr-team":
      return <RRTeamPage role={role} onRRClick={onOpenRR} />;

    case "rr-dev-team":
      return <RRDevTeamPage role={role} onRRClick={onOpenRR} onNewRR={() => onNavigate("rr-form")} />;

    case "feature-id":
      return <FeatureIDPage />;

    case "user-story":
      return <UserStoryPage />;

    case "bug-fix-rr": {
      const isReviewer = role === "rr-team" || role === "privacy" || role === "tops";
      if (!isReviewer && !rrTeamApproved) return <LockedDocumentPlaceholder />;
      const reviewer = role === "privacy" ? { name: "Privacy Team", initials: "PR" } : role === "tops" ? { name: "TOPs Team", initials: "TP" } : { name: "RR Team", initials: "RR" };
      return <BugFixRRPage rrId={openRRId} mode={isReviewer ? "reviewer" : undefined} reviewer={isReviewer ? reviewer : undefined} />;
    }

    case "rr-form":
    case "rr-submission":
      return <RRFormPage rrType={rrType} mode={role === "rr-team" ? "reviewer" : undefined} rrId={openRRId} />;

    case "my-approvals":
      return <MyApprovalsPage />;

    case "business-approval":
      return <BusinessApprovalPage rrId={openRRId ?? ""} />;

    case "impact-approval":
      return <ImpactApprovalPage rrId={openRRId} />;

    case "arb-number":
      return <ARBNumberPage />;

    case "use-case-number":
      return <UseCaseNumberPage />;

    case "ranger-policy-approval":
      return <RangerPolicyApprovalPage />;

    case "admin-overview":
      return <SuperAdminPage />;

    case "deployments":
      return <DeploymentsPage />;

    case "analytics":
      return <AnalyticsPage />;

    case "notifications":
      return <NotificationsPage onOpen={onOpenNotification} />;

    case "rr-agent":
      return <RRAgentPage rrId={openRRId} onChooseRR={onChooseRR} onNewRR={onAgentNewRR} onOpenThread={onOpenThread} />;

    case "rr-validation":
      return <ValidationAssistantView role={role} rrId={openRRId} />;

    // These are intercepted in App before reaching PageContent
    case "rr-dashboard":
    case "rr-team-dashboard":
    case "my-teams":
      return null;

    default: {
      // Exhaustiveness guard — TypeScript errors here if a PageKey variant is unhandled.
      const _: never = activePage;
      return null;
    }
  }
}

// ── Navigation persistence (survives a page refresh) ─────────────────────────

interface SavedNav { role: string; activeSection: string; activePage: PageKey | ""; openRRId?: string }
const navKey = (userId: string) => `rr_nav:${userId}`;

function loadNav(userId: string): SavedNav | null {
  try {
    const raw = localStorage.getItem(navKey(userId));
    return raw ? (JSON.parse(raw) as SavedNav) : null;
  } catch {
    return null;
  }
}

function saveNav(userId: string, nav: SavedNav) {
  try {
    localStorage.setItem(navKey(userId), JSON.stringify(nav));
  } catch {
    // storage unavailable (private window etc.) — persistence is best-effort
  }
}

// ── App shell ─────────────────────────────────────────────────────────────────

export default function App() {
  const { user: authUser, isLoading: authLoading, login, logout } = useAuth();
  const [role, setRole] = useState<UserRole>(null);
  const queryClient = useQueryClient();

  const [activeSection, setActiveSection] = useState("dashboard");
  const [activePage, setActivePage] = useState<PageKey | "">("");
  const [rrType, setRRType] = useState<RRType>(() => (localStorage.getItem("rrType") as RRType) ?? "normal");
  const handleRRTypeChange = (t: RRType) => { setRRType(t); localStorage.setItem("rrType", t); };
  const [openRRId, setOpenRRId] = useState<string | undefined>(undefined);
  const [newRRMode, setNewRRMode] = useState(false);

  // Seed role from JWT on first load; role-picker in sidebar can still override locally.
  // Also restores where this user was before a reload (page, section, open RR, role override),
  // so a refresh doesn't dump them back on the landing page. Persisting only starts once the
  // restore has run, otherwise the initial defaults would overwrite what was saved.
  const [navRestored, setNavRestored] = useState(false);
  useEffect(() => {
    if (!authUser) return;
    const saved = loadNav(authUser.userId);
    setRole((saved?.role as UserRole) ?? (authUser.role as UserRole));
    if (!saved && authUser.role === "data-engineer") setActivePage("deployments");
    if (saved) {
      setActiveSection(saved.activeSection);
      setActivePage(saved.activePage);
      setOpenRRId(saved.openRRId);
    }
    setNavRestored(true);
  }, [authUser?.userId]);
  useEffect(() => {
    if (!authUser || !navRestored || !role) return;
    saveNav(authUser.userId, { role, activeSection, activePage, openRRId });
  }, [authUser?.userId, navRestored, role, activeSection, activePage, openRRId]);
  const { data: currentRR, error: currentRRError } = useRR(openRRId ?? "");
  // A restored (or stale) openRRId the server says doesn't exist for this user — e.g. an RR
  // another user created and this one can't see — would otherwise 404 on every render. Drop it.
  useEffect(() => {
    if (openRRId && currentRRError && /not found/i.test(currentRRError.message)) setOpenRRId(undefined);
  }, [openRRId, currentRRError]);
  // Default true (editable) when no backend data — keeps sample RRs accessible
  const rrTeamApproved = currentRR
    ? currentRR.stages.some((s) => s.stage_id === "rr-team" && s.status === "approved")
    : true;
  const { data: serverTeams = [], isLoading: teamsLoading } = useTeams();
  const createTeam = useCreateTeam();
  const deleteTeam = useDeleteTeam();
  const savedTeams: SavedTeam[] = serverTeams.map(toSavedTeam);

  const handleNavigate = (page: PageKey) => {
    setActivePage(page);
  };

  const handleOpenRR = (id: string) => {
    setOpenRRId(id);
    setNewRRMode(false);
    setActiveSection("tasks");
    const isManagerOrReviewer = role === "rr-team" || role === "privacy" || role === "tops" || role === "rr-manager" || role === "admin";
    setActivePage(isManagerOrReviewer ? "rr-team-dashboard" : "");
  };

  // A notification about an RR opens that RR. When it is a send-back, it lands on the first flagged
  // field of the page that holds it, so the developer can change it right away.
  const handleOpenNotification = async (n: Notif) => {
    if (!n.rr_id) return;
    const rrId = n.rr_id;
    if (role !== "developer" && role !== "pdm") { handleOpenRR(rrId); return; }
    setOpenRRId(rrId);
    setNewRRMode(false);
    setActiveSection("tasks");
    // a chat message: open the RR on its form, where the chat is already showing beside it
    if (n.type === "message") { setActivePage("rr-form"); return; }
    try {
      const rr = await apiFetch<ServerRR>(`/rrs/${rrId}`);
      const key = Object.keys(rr.stages.find((s) => s.status === "revise")?.flags ?? {})[0];
      if (!key) { setActivePage(""); return; }
      setPendingFocus(rrId, key);
      const docPage = rr.rr_type === "minor" ? "minor-rr" : rr.rr_type === "bug-fix" ? "bug-fix-rr" : "rr-document-full";
      setActivePage(isRRFormField(key) ? "rr-form" : docPage);
    } catch {
      setActivePage("");
    }
  };

  // "Start a new RR" from the RR Assistant's empty state. The dashboard's onNewRR
  // clears openRRId and resets activePage to "", which renders RRDashboardPage and
  // leaves the assistant unreachable — the one entry point built for drafting a new
  // RR was the one that could never show the chat. This creates the RR, opens it,
  // and stays on "rr-agent" so FormAssistantView mounts with a real thread.
  const createRR = useCreateRR();
  const handleAgentNewRR = async () => {
    try {
      // Reuse the user's own blank draft instead of piling up a new "Untitled RR" on every click.
      const mine = await apiFetch<ServerRR[]>("/rrs");
      const blank = mine.find((r) => r.title === "Untitled RR" && !r.display_id && r.status === "draft" && r.created_by === authUser?.userId
        && !r.area_path && !r.iteration && !r.deployment_type && !r.eta && !r.use_case_number && !r.arb_number
        && !r.use_cases?.length && !Object.keys(r.form_data ?? {}).length);
      const rr = blank ?? await createRR.mutateAsync({ title: "Untitled RR", type: "Standard RR" });
      setNewRRMode(false);
      setOpenRRId(rr.id);
      setActiveSection("tasks");
      setActivePage("rr-agent");
    } catch {
      // Creation failed (agent/backend down, warehouse cold) — leave the user on the
      // empty state rather than navigating them somewhere with no explanation.
    }
  };

  const handleSaveTeam = (team: Omit<SavedTeam, "id">) =>
    createTeam.mutate({ name: team.name, members: { developers: team.developers, leads: team.leads, pdms: team.pdms } });

  const handleDeleteTeam = (id: string) => deleteTeam.mutate(id);

  const isDeveloperRole  = role === "developer";
  const isPDMRole        = role === "pdm";
  const isDevOrPDMRole   = isDeveloperRole || isPDMRole;
  const isDeveloperLanding = activePage === "" && activeSection === "tasks"     && isDevOrPDMRole;
  const isDashboardDefault = activePage === "" && activeSection === "dashboard" && isDevOrPDMRole;
  const isRRDashboard      = activePage === "rr-dashboard"                      && isDevOrPDMRole;
  const isMyTeams          = activePage === "my-teams"                          && isDevOrPDMRole;
  const isReviewerRole    = role === "rr-team" || role === "privacy" || role === "tops" || role === "admin";
  const { data: notifData } = useNotifications();
  const unreadCount = (notifData ?? []).filter(n => !n.read).length;
  const isRRTeamDashboard = activePage === "rr-team-dashboard" && (isReviewerRole || role === "rr-manager");

  // Auth loading — blank screen while token is verified
  if (authLoading) {
    return <div className="flex h-screen w-screen bg-[#000000]" />;
  }

  // Not authenticated — show login form
  if (!authUser) {
    return (
      <div className="flex h-screen w-screen bg-[#000000] overflow-hidden">
        <LoginScreen onLogin={login} />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen bg-[#000000] overflow-hidden">
      <IconNavigation
        activeSection={activeSection}
        onSectionChange={(section) => {
          setActiveSection(section);
          if (role === "admin") setActivePage("admin-overview");
          else if (role === "rr-manager") setActivePage("rr-team-manager");
          else if (role === "data-engineer") setActivePage("deployments");
          else if (role === "rr-team" || role === "privacy" || role === "tops")
            setActivePage(section === "tasks" ? "rr-team-dashboard" : "rr-team");
          else setActivePage("");
        }}
        role={role}
        onSignOut={logout}
        onRoleChange={async (newRole) => {
          // Demo role switching must actually re-authenticate — the backend now
          // enforces roles from the JWT, not just from this local state.
          const cred = CREDENTIALS.find((c) => c.username === newRole);
          if (cred) {
            try {
              await login(cred.username, cred.password);
            } catch {
              return;
            }
            queryClient.invalidateQueries();
          }
          setRole(newRole);
          setActiveSection("dashboard");
          if (newRole === "admin") setActivePage("admin-overview");
          else if (newRole === "rr-manager") setActivePage("rr-team-manager");
          else if (newRole === "rr-team" || newRole === "privacy" || newRole === "tops") setActivePage("rr-team");
          else setActivePage("");
        }}
      />

      {role && (
        <>
          <DetailSidebar
            activeSection={activeSection}
            onNavigate={handleNavigate}
            role={role}
            rrType={rrType}
          />
          <main className="flex-1 flex flex-col overflow-hidden bg-neutral-950">
            <Breadcrumb
              items={getBreadcrumbs(activePage, role, activeSection)}
              onNotificationsClick={() => setActivePage("notifications")}
              unreadCount={unreadCount}
            />
            {(isDeveloperLanding || isRRDashboard) ? (
              <RRDashboardPage newRR={newRRMode} rrType={rrType} onRRTypeChange={handleRRTypeChange} defaultSelectedId={openRRId} savedTeams={savedTeams} onNewRR={() => { setNewRRMode(true); setOpenRRId(undefined); setActiveSection("tasks"); setActivePage(""); }} onExitNewRR={(id) => { setNewRRMode(false); if (id) setOpenRRId(id); }} onDeleteRR={() => setOpenRRId(undefined)} onSelectRR={setOpenRRId} />
            ) : isRRTeamDashboard ? (
              <RRDashboardPage readOnly rrType={rrType} onRRTypeChange={handleRRTypeChange} defaultSelectedId={openRRId} savedTeams={savedTeams} onSelectRR={setOpenRRId} />
            ) : isDashboardDefault ? (
              <RRDevTeamPage role={role} onRRClick={handleOpenRR} onNewRR={() => { setNewRRMode(true); setOpenRRId(undefined); setActiveSection("tasks"); setActivePage(""); }} />
            ) : isMyTeams ? (
              <MyTeamsPage savedTeams={savedTeams} isLoading={teamsLoading} onSave={handleSaveTeam} onDelete={handleDeleteTeam} />
            ) : (
              <PageContent
                activePage={activePage}
                role={role}
                rrType={rrType}
                onNavigate={handleNavigate}
                onOpenRR={handleOpenRR}
                openRRId={openRRId}
                rrTeamApproved={rrTeamApproved}
                onChooseRR={() => { setActiveSection("tasks"); setActivePage(""); }}
                onNewRR={() => { setNewRRMode(true); setOpenRRId(undefined); setActiveSection("tasks"); setActivePage(""); }}
                onAgentNewRR={handleAgentNewRR}
                onOpenThread={setOpenRRId}
                onOpenNotification={handleOpenNotification}
              />
            )}
          </main>
        </>
      )}
    </div>
  );
}
