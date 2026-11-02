# CLAUDE.md

Orientation for an AI assistant or a new developer. The root `README.md` (one level up) is the
authoritative guide to setup, architecture and deployment; `docs/HANDOVER.md` lists open work.
This file is the codebase reference. The per-component notes further down were written during the
build and some details have drifted (for example sample-data tables or sidebar items); when in
doubt trust the code, and `src/app/components/sidebar/sidebarConfig.tsx` for navigation.

## What this project is

A **Release Request (RR) Portal**: a role-based internal tool for taking data-pipeline release
requests through drafting, documentation, a review chain (RR Team, Privacy, TOPs), deployment and
tracking, with an AI assistant and analytics. It runs on Databricks: two **Databricks Apps**
(`rr-portal` = Node API + React build, `rr-agent` = Python LangGraph service), **Lakebase**
(managed Postgres) as the system of record, Model Serving for the LLM, and Unity Catalog + SQL
Warehouse + AI/BI dashboards for analytics.

## How to run this project

1. `internship-UI-main/.env` must exist (copy `.env.example`): `JWT_SECRET` plus the `LAKEBASE_*`
   connection values. Without a reachable Lakebase the API never becomes ready. The schema must
   exist (`db/migrations/*.sql`, applied in order with `server/scripts/apply-migration.ts`).
2. Check whether servers are already up before launching: `curl http://localhost:3001/health`.
3. API: `cd server && npm run dev` (port 3001, reads `../.env`).
4. Frontend: `npm run dev` from `internship-UI-main/` (port 5173, Vite proxies API paths).
5. Agent (optional): `cd rr-agent && .venv/Scripts/python.exe app.py` (port 8000; mock mode
   without Databricks credentials). On Windows never use `uvicorn app:app` directly.

Gotchas: do not append `&` to a command you also background with the harness (the shell detaches
and the process is orphaned); if Vite says "Port 5173 is in use", the first launch is probably
still serving, so check with curl/netstat and kill only the duplicate.

**Demo credentials** (seeded on first start, one per role):

| username | password | role |
|---|---|---|
| developer | dev123 | developer |
| pdm | pdm123 | pdm |
| rr-manager | mgr123 | rr-manager |
| rr-team | team123 | rr-team |
| privacy | priv123 | privacy |
| tops | tops123 | tops |
| data-engineer | data123 | data-engineer |
| admin | admin123 | admin (Super Admin) |


## Tech stack

### Frontend
- **React + TypeScript**, built with **Vite**
- **Tailwind CSS** (v4, via `@tailwindcss` + `tw-animate-css`) for styling
- **shadcn/ui** component primitives (Radix UI under the hood) in `src/app/components/ui/`
- **@tanstack/react-query** for data fetching, caching, and mutation
- **@carbon/icons-react** for icons throughout
- Font: Lexend (Regular / SemiBold), applied via Tailwind arbitrary font classes like
  `font-['Lexend:Regular',_sans-serif]`
- Dark theme only (`bg-[#000000]` / `neutral-9xx` palette, blue accent `#2563eb`)

### Backend (`server/`)
- **Hono** web framework + **@hono/node-server** on port 3001 (`index.ts`)
- **Node 22+** with `--experimental-strip-types` (native TypeScript, no transpile step in dev);
  production runs one esbuild bundle, `server/dist/bundle.mjs` (`scripts/build-server.mjs`)
- **Lakebase (Postgres)** through a `pg` pool (`db/request-context.ts`). Every request runs in one
  transaction with the caller's id and role set as session variables, so Postgres **row-level
  security** (`db/migrations/0003`) filters rows even if a route forgets to. `db/client.ts` holds
  the `query()` helper (`?` placeholders), the boot checks and the demo-user seeding.
- **JWT** via `jsonwebtoken`, kept in `localStorage("rr_token")`, sent as `X-RR-Token` (the
  Databricks Apps proxy strips `Authorization`). HS256 with `JWT_SECRET`; RS256 when
  `JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY` are set (`middleware/auth.ts`)
- Routes (mounted in `app.ts`): `auth`, `rrs` (CRUD, stages, submit, resubmit, gate, summary),
  `attachments`, `documentContext`, `chat`, `tops`, `teams`, `arb`, `registry` (use cases, ARBs,
  number ledger), `deployments`, `notifications`, `approvals` (outbound and My Approvals),
  `analytics` (dashboard ids and demo RR table), `agents` (proxy to `rr-agent`)
- `lib/maskDocument.ts` masks raw PII before a write; `lib/stageDetail.ts` validates reviewer flags
  and snapshots; `lib/databricksAuth.ts` mints the service-principal token for the agent proxy

### AI service (`rr-agent/`)
Python FastAPI + LangGraph. `graph.py` is the state machine (ground, draft all sections, review
loop, compaction, three approval stages); `app.py` exposes `/agents/stream|resume|chat|validate|
summarize|checkpoints|restore`; `uc.py` searches Unity Catalog tables and checks duplicates;
`databricks_auth.py` does OAuth M2M. Checkpoints persist to Lakebase through `DATABASE_URL`.

## Entry point & top-level structure

```
server/
  app.ts                    — Hono app: CORS/logger/health/debug, mounts all routers
  index.ts                  — local/Node entry: serves built frontend, starts on port 3001,
                              runs DB init (retried 3x) after the server is already listening
  db/
    client.ts               — Lakebase `query()` helper; initSchema() (checks the schema exists);
                              seed*/ensure* helpers; migration helpers
    ready.ts                — `dbReady` promise / `setDbReady()`, gates routes on DB init
  middleware/auth.ts        — requireAuth/requireRole middleware; JWT sign/verify; JWTPayload
                              type; STAGE_ROLES; canApproveStage()
  lib/
    password.ts             — password hashing (bcrypt)
    databricksAuth.ts        — service-principal token fetch for the rr-agent proxy
  routes/
    auth.ts                — POST /auth/login, GET /auth/me
    rrs.ts                 — CRUD for /rrs and /rrs/:id/stages
    chat.ts                — GET/POST/DELETE /rrs/:id/messages
    teams.ts               — GET/POST/DELETE /teams
    tops.ts                — GET/PATCH /rrs/:id/tops-info
    arb.ts                  — GET/PUT /arb (per-user ARB number data)
    notifications.ts        — GET/PATCH/DELETE /notifications, scoped to the caller's role
    approvals.ts             — approvalRequestsRouter (/approval-requests) and
                              myApprovalsRouter (/my-approvals): owned databases, source
                              access requests, impact notifications, ARB meetings
    agents.ts                — proxies /agents/* to the rr-agent Databricks App

src/
  lib/
    api.ts                 — apiFetch<T>: typed fetch wrapper with Bearer token from localStorage
    auth.ts                — useAuth(): verify-on-load, login, logout; AuthUser type
  hooks/
    useRRs.ts              — useRRs, useRR, useCreateRR, useUpdateRR, useUpdateStage;
                             toTableItem / toDashboardItem adapters for consumer shapes
    useApprovals.ts        — useChatMessages (5s poll), useSendMessage, useApprovalStages, usePatchStage
    useTeams.ts            — useTeams, useCreateTeam, useDeleteTeam; toSavedTeam adapter
    useTopsInfo.ts         — useTopsInfo, useUpdateTopsInfo
  main.tsx                 — React root, wraps App in QueryClientProvider, mounts into #root
  styles/                  — Tailwind setup + theme tokens (see "Styles" below)
  app/
    App.tsx                — top-level shell: role gate, sidebar, page router
    components/
      sidebar/             — left-hand navigation (icon rail + detail sidebar)
      pages/                — one file per "screen" / page
      ui/                   — shadcn/ui primitives (buttons, dialogs, tables, etc.)
      figma/                — Figma-export helper component
      imports/              — raw Figma-exported assets (logo SVG paths)
```

## `src/app/App.tsx` — app shell & router

- Uses `useAuth()` from `src/lib/auth.ts` to verify the JWT on mount. While the token is
  being checked, renders a blank screen. If unauthenticated, renders `LoginScreen`. On
  successful login, `role` is seeded from the JWT payload automatically.
- Holds top-level state:
  - `role` (`UserRole`): active persona — `developer`, `pdm`, `rr-manager`, `rr-team`,
    `privacy`, `tops`, `admin`. Seeded from the JWT on load; can still be overridden via the
    `RolePicker` in `IconNavigation` for demo switching without re-logging in.
  - `activeSection`: top-level icon-nav section (`"dashboard"` or `"tasks"`).
  - `activePage`: the specific page/string id rendered in the main content area.
  - `rrSubmission`: data captured from the RR Form, used to drive the approval flow.
  - `rrType` (`RRType`): the currently selected **RR Type** — `"normal" | "minor" | "bug-fix"`
    — controls which sidebar items/pages are shown for the Developer role (see below).
- `savedTeams` is no longer local state — it comes from `useTeams()` (React Query); mutations
  `useCreateTeam` / `useDeleteTeam` replace `setSavedTeams`.
- Once authenticated and `role` is set, renders:
  - `IconNavigation` (far-left icon rail: Dashboard / Tasks + role picker)
  - `DetailSidebar` (the contextual nav menu, driven by `sidebarConfig`)
  - `<main>` — if `activePage === ""` and `activeSection === "tasks"` and `role` is `developer`
    or `pdm`, renders `RRDashboardPage` directly. Otherwise delegates to `PageContent`, a big
    switch statement mapping `activePage` → the actual page component.

### Routing table (in `PageContent`)

| `activePage` value(s) | Component |
|---|---|
| `source-approval` | `SourceApprovalPage` |
| `impact-approval` | `ImpactApprovalPage` |
| `rr-document`, `rr-doc-introduction`, `rr-doc-data-paths`, `rr-doc-table-information`, `rr-doc-dfd`, `rr-doc-delivery-checklist`, `rr-doc-execution-steps`, `rr-doc-test-results` | `RRDocumentPage` (per-section view; `section` prop derived from the page id) |
| `rr-document-full` | `RRDocumentFullPage` (all RR Document sections combined into one scrollable page) |
| `minor-rr` | `MinorRRPage` |
| `rr-management` | `RRManagementPage` |
| `release-pipeline` | `ReleasePipelinePage` |
| `rr-team-manager` | `RRTeamManagerPage` |
| `rr-team` | `RRTeamPage` |
| `rr-dev-team` | `RRDevTeamPage` |
| `feature-id` | `FeatureIDPage` |
| `user-story` | `UserStoryPage` |
| `bug-fix-rr` | `BugFixRRPage` |
| `rr-form` | `RRFormPage` |
| `rr-submission` | `RRApprovalPage` (if a submission exists) or back to `RRFormPage` |
| `my-approvals` | `MyApprovalsPage` |
| `admin-overview` | `SuperAdminPage` |
| *(empty, tasks section, developer/pdm role)* | `RRDashboardPage` (landing screen) |
| *(anything else)* | "Select a section from the sidebar" placeholder |

## `src/app/components/sidebar/` — navigation system

- **`types.ts`** — shared types:
  - `UserRole` — the 7 personas + `null`: `developer`, `pdm`, `rr-manager`, `rr-team`, `privacy`, `tops`, `admin`.
  - `RRType` — `"normal" | "minor" | "bug-fix"`, the RR Type selector value (Developer/PDM role).
  - `MenuItem`, `MenuSection`, `SidebarContent` — shape of the sidebar's data-driven config.

- **`constants.tsx`** — `SOFT_SPRING_EASING` (shared transition curve) and `ROLE_OPTIONS`
  (label/sub/icon for each `UserRole`, used by the role picker UI).

- **`IconNavigation.tsx`** — the far-left 64px icon rail. Shows Dashboard/Tasks icons
  (filtered by role via `getVisibleNavItems`) and the `RolePicker` at the bottom.

- **`RolePicker.tsx`** — dropdown used to switch the active `UserRole` from the icon rail.

- **`RoleGateScreen.tsx`** — full-screen role picker; superseded by `LoginScreen` as the
  unauthenticated gate. Still exists but is no longer on the main render path in `App.tsx`.

- **`LoginScreen.tsx`** — dark-themed login form rendered when `useAuth()` returns no user.
  Has 6 quick-fill credential buttons (one per demo role). On success, `useAuth().login`
  stores the JWT and `App.tsx` seeds `role` from the decoded payload.

- **`sidebarConfig.tsx`** — **the single source of truth for sidebar contents**.
  `getSidebarContent(activeSection, role, rrType)` returns a `SidebarContent` object
  (`title` + `sections[]`) based on:
  - `role === "admin"` → "Super Admin" menu (Admin Overview → `admin-overview`, Release Pipeline, RR Status).
  - `role === "rr-manager"` → "RR Manager" menu (**RR Status** → `rr-team-manager`, Release Pipeline).
  - `role === "rr-team"` → "RR Team" dashboard or "RR Task View" (RR Form, RR Document
    w/ subsections including Minor RR, Data Entry).
  - `role === "developer"` or `role === "pdm"` → "Dashboard" (RR Management: Task Manager,
    My Teams, My Approvals) or "RR Task View" with **Approvals**, **Identifiers**, RR Form,
    and RR Document. The Approvals and Identifiers children differ by role; the RR Document
    link differs by `rrType`. Two helper functions in `sidebarConfig.tsx` encapsulate this:
    - **`getApprovalChildren(role)`** — returns role-specific approval links:
      - `developer`: Source Approval (→ `source-approval`), Impact Approval (→ `impact-approval`)
      - `pdm`: Business Approval (→ `business-approval`), Ranger Policy Approval
    - **`getIdentifierChildren(role, rrType)`** — returns role-specific identifier links,
      with the secondary identifier hidden for minor/bug-fix RR types:
      - `developer`: User Story ID (→ `user-story`); normal RR adds ARB Number
      - `pdm`: Feature ID (→ `feature-id`); normal RR adds Use Case Number
    - **RR Document link** varies by `rrType`:
      - `"normal"` → `rr-document-full` (combined one-page document)
      - `"minor"` → `minor-rr`
      - `"bug-fix"` → `bug-fix-rr`
  - Anything else → empty "Dashboard".

- **`RRTypeSelector.tsx`** — the "Select RR Type" segmented control (Normal RR / Minor RR /
  Bug Fix). **No longer rendered in the sidebar** — it was moved to `RRDashboardPage` (toolbar
  row, next to the RR selector dropdown). The component file still exists and its logic is
  inlined directly in `RRDashboardPage`. Lifted state (`rrType`/`onRRTypeChange`) still lives
  in `App.tsx` and is passed as props to `RRDashboardPage`.

- **`DetailSidebar.tsx`** — the wider contextual sidebar. Renders `SearchContainer` (for
  non-tasks sections) or an "In Progress" pill (tasks section, non-developer/pdm roles only —
  the pill is hidden for developer and pdm since status is shown on the dashboard instead).
  Iterates `content.sections` from `getSidebarContent` and renders a `MenuSectionGroup` per
  section. Supports collapsing to an icon-only rail. `rrType` prop is still accepted (passed
  through to `getSidebarContent` to drive document link routing), but `onRRTypeChange` is no
  longer used internally.

- **`MenuItems.tsx`** — building blocks for the sidebar list:
  - `MenuItem` — a top-level row (icon + label, optionally a dropdown chevron).
  - `SubMenuItem` — indented child row (used for dropdown children like RR Document
    subsections).
  - `TeamMemberForm` — inline email-list editor (no longer used in Developer/PDM sidebar; team
    membership is now managed in `RRDashboardPage`).
  - `MenuSectionGroup` — renders a section title + its `MenuItem`s, expanding
    dropdowns/team forms as needed.

## `src/app/components/pages/` — screens

### RR Dashboard (Developer / PDM landing)

- **`RRDashboardPage.tsx`** — landing screen for the Developer and PDM roles when the tasks
  section is active and no page has been selected. Receives `rrType` + `onRRTypeChange` props
  from `App.tsx` (the only external dependency — no imports from other page files).

  **Data model** — `RRDashboardItem` holds per-RR fields: `id`, `title`, `type`, `status`,
  `eta`, `completion`, `developers[]`, `leads[]`, `pdms[]`, `documentApprovals[]`,
  `sourceApprovals[]`, `lastEdited`, `createdBy`, `createdDate`. Five sample RRs in
  `SAMPLE_RRS` share IDs with `RRDevTeamPage` / `RRTeamManagerPage` for consistency.

  **Header block**:
  - Title "RR Dashboard" + subtitle (`id · title · by createdBy on createdDate`).
  - **"Create New RR"** button (blue accent, `DocumentAdd` icon) — navigates to `rr-form` via the
    `onNewRR` prop passed from `App.tsx`.

  **Toolbar row** (below header):
  - **Custom RR selector dropdown** — dark-themed `<button>` that opens a bespoke panel
    (not a native `<select>`). Shows `id`, title, and a status pill per option; the active RR
    has a `CheckmarkFilled` indicator. Closes on outside click (`useRef` + `mousedown` listener).
    Updates the dashboard view only — no effect on `activePage` or sidebar.
  - **RR Type segmented control** — inlined from `RRTypeSelector.tsx` style; Normal RR / Minor
    RR / Bug Fix pills. Calls `onRRTypeChange` which updates `rrType` in `App.tsx`, continuing
    to drive sidebar document-link routing.

  **Stats row** — 4 cards: Status (icon + colored badge), ETA, Completion (% + progress bar),
  Last Edited (date + "by name").

  **Team Members** — 3 equal panels side by side: Developer Team, Lead Team, PDM Team. Each
  panel enforces **min 1, max 2** members independently. Email inputs with add / remove buttons;
  local state, reset on RR switch.

  **Approvals** — 2 panels side by side:
  - *Document Approvals*: Privacy → RR Team → TOPs (or RR Team only for Minor RR). Read-only
    status badges; "n / total approved" counter.
  - *Source Approvals*: filtered by the `role` prop via `getVisibleSourceApprovals()`.
    Developer sees Source, Impact; PDM sees Business, Ranger Policy, Retention.
    The readOnly RR Team view (no `role` prop) shows all 6. Each row has a **Required /
    Optional toggle** button. When "Optional", the status is hidden (shows "—"). When
    "Required", the approval status badge is displayed. Initialized from the RR's data
    (non-pending approvals default to Required), reset on RR switch via `useEffect`.

  **Load Saved Teams** — the modal that opens when clicking "Load Saved Team" in the Team
  Members header. Teams come from `useTeams()` (backend-persisted); a demo "Pipeline Team
  Alpha" is seeded in `server/db/client.ts` so the modal is non-empty on first run.

### RR Document / Minor RR / Bug Fix RR

- **`RRDocumentPage.tsx`** — the original per-section RR Document view. Exports:
  - `SECTION_META` — ordered map of section keys → `{ title, subtitle }` for: `introduction`,
    `data-paths`, `table-information`, `dfd`, `delivery-checklist`, `execution-steps`,
    `test-results`.
  - `SectionContent` — renders the form fields/tables for a given section key.
  - `RRDocumentPage` (default page) — renders one section (header + `SectionContent`),
    selected via the `section` prop. Used for the `rr-doc-*` routes.
  - Local to this file: `StepField` (numbered execution step) and `TEST_STATS` sample data.
    All other primitives (`Field`, `TextArea`, `AutomatedField`, `EditableTable`, `UploadZone`,
    `ScreenshotCard`) live in `shared/FormPrimitives.tsx`.
  - The `table-information` section includes a **"Sample Data"** `EditableTable` (0..*) for
    capturing row-level sample data per table (columns: Table Name, Column Name, Sample Value
    1–3). The equivalent field exists in `MinorRRPage.tsx` (Technical tab, after Impacted
    Tables) and `BugFixRRPage.tsx` (Impact tab, after Impacted Table).

- **`RRDocumentFullPage.tsx`** — the **Normal RR** document view. Reuses `SECTION_META` +
  `SectionContent` from `RRDocumentPage.tsx`. Navigation is via a **`SectionTabs` pill bar**
  (7 tabs: Introduction → Data Paths → Table Information → Data Flow Diagram → Delivery
  Checklist → Execution Steps → Test Results) — only the active tab's content is shown.
  A `CompletionBar` sits above the tabs. A sticky `DocumentSubmitFooter` at the bottom
  submits for review and offers a "Side by side" split view.

- **`MinorRRPage.tsx`** — the lightweight "Minor RR" document. Navigation via a **6-tab
  `SectionTabs` bar**: Basic Info · Delivery · Technical · Approvals · Deployment ·
  Test Results. Identical submit/split-view behaviour to `RRDocumentFullPage`. The inner
  form logic is extracted into `MinorRRForm` for split-view reuse.

- **`BugFixRRPage.tsx`** — the "Bug Fix RR" document. Navigation via a **5-tab `SectionTabs`
  bar**: Bug / Task Info · Analysis · Impact · Execution · Rollback & Sanity.

### RR Form & Approval flow

- **`RRFormPage.tsx`** — the main "create/edit RR" form. Navigation via a **`SectionTabs`
  pill bar** — tabs: Task Details · Use Cases · Deployment · Related Work · Business Info ·
  Delivery · Efforts. When `rrType` is `"minor"` or `"bug-fix"` a "Minor/Bug Fix" tab is
  inserted between "Related Work" and "Business Info". A sticky `DocumentSubmitFooter`
  submits for review and offers a "Side by side" split view. On submit, transitions to
  `DocumentApprovalPage` with `RR_DOCUMENT_STAGES` (RR Team only). Exports `RRSubmissionData`
  type and still accepts an `onSubmit` callback (wired to `App.tsx`'s `handleRRSubmit` for
  the legacy `rr-submission` route). Supports reviewer mode (`mode="reviewer"`) with
  pre-filled read-only fields and per-field flag buttons.

- **`RRApprovalPage.tsx`** — post-submission approval tracking screen reached from the
  **RR Form** flow (via `App.tsx` → `rr-submission` route). Uses `RR_DOCUMENT_STAGES`
  (RR Team only). Combines `ApprovalStatusBar`, `ApprovalSummaryPanel`, `ApprovalChatBox`.

- **`DocumentApprovalPage.tsx`** — generic approval tracking page consumed by RR Document
  (Normal RR) and Minor RR submissions. Accepts a `stages` prop so the approval flow is
  configurable per use-case without modifying shared infrastructure (OCP).
  - **Normal RR Document** → passes `STAGES` (Privacy → RR Team → TOPs)
  - **Bug Fix RR Document** → passes `STAGES` (Privacy → RR Team → TOPs)
  - **Minor RR Document** → passes `RR_DOCUMENT_STAGES` (RR Team only)
  - **RR Form** → passes `RR_DOCUMENT_STAGES` (RR Team only)

- **`DocumentSubmitFooter.tsx`** — reusable sticky footer rendered at the bottom of
  `RRDocumentFullPage`, `MinorRRPage`, and `RRFormPage`. Provides two actions:
  - "Submit for Review" — transitions the page to the approval view.
  - "Side by side" toggle — splits the view 50/50 so the developer can see their form
    alongside the approval chat simultaneously.

- **`RRApprovalTypes.ts`** — shared types/constants for the approval flow: `ApprovalStatus`,
  `ApprovalStage`, `ChatMessage`, the ordered `STAGES` list (Privacy → RR Team → TOPs),
  `RR_DOCUMENT_STAGES` (RR Team only — for RR Form and Minor RR submission flows),
  `STAGES_TOPS_REGULATED` (Privacy → TOPs → RR Team — activated when "Regularised by TOPs"
  is selected on the document form), and canned `REVISION_MESSAGES`.

  **Approval stage matrix:**
  | Flow | Default stages | "Regularised by TOPs" stages |
  |---|---|---|
  | RR Form (all types) | RR Team only (`RR_DOCUMENT_STAGES`) | — (toggle not shown on RR Form) |
  | Normal RR Document | Privacy → RR Team → TOPs (`STAGES`) | Privacy → TOPs → RR Team (`STAGES_TOPS_REGULATED`) |
  | Bug Fix RR Document | Privacy → RR Team → TOPs (`STAGES`) | Privacy → TOPs → RR Team (`STAGES_TOPS_REGULATED`) |
  | Minor RR Document | RR Team only (`RR_DOCUMENT_STAGES`) | Privacy → TOPs → RR Team (`STAGES_TOPS_REGULATED`) |

- **`ApprovalStatusBar.tsx`** — renders one clickable badge per approval stage; also exports
  `cycleStatus()` (pending → reviewing → approved → revise → …) used by the parent page.

- **`ApprovalSummaryPanel.tsx`** — presentational left panel: animated status ring, stage
  timeline, and a summary of the original submission. Accepts an optional `stages` prop to
  override the default `STAGES` constant, enabling reuse by `DocumentApprovalPage` (LSP/OCP).
  Data prop accepts the `SubmissionSummaryData` interface (a superset of `RRSubmissionData`).

- **`ApprovalChatBox.tsx`** — presentational right panel: chat thread grouped by sender,
  with a sticky "revise and resubmit" banner when a stage requires changes. Accepts an
  optional `stages` prop to override `STAGES` for custom flows.

- **`RRSubmissionPage.tsx`** — an alternate/earlier submission-tracking view (per-stage
  status cards driven by local `Stage[]` state). Kept for reference; current flow routes
  through `RRApprovalPage` instead.

### Identifiers / supporting forms

- **`FeatureIDPage.tsx`** — form for capturing the Feature ID (Epic/Initiative link, work
  items, team details, delivery, effort, development links) — the "Identifiers → Feature ID"
  sub-page for the **PDM** role only.

- **`UserStoryPage.tsx`** — form for capturing/linking a Jira user story (story ID,
  acceptance criteria, team details, etc.) — the "Identifiers → User Story ID" sub-page for
  the **Developer** role only.

- **`BusinessApprovalPage.tsx`** — kanban board (Approved / Reviewing / Pending columns) for
  PDM business approvals. The **Create New Approval** modal collects: title (required),
  description, business team (required), approver emails (1..\*, list editor with add/remove),
  tables required (0..\*, same pattern), and a retention toggle. When retention is "Yes", two
  conditional fields appear: duration required for and why retention is required (both
  required). Sub-components `FieldLabel`, `ListEditor`, and `RetentionSection` are defined
  within the file for modal composition. `ApprovalCard` shows business team, approver summary,
  and tag badges for table count and retention duration.

- **`SourceApprovalPage.tsx`** — table of source-system datasets with approval status
  (Approved/Pending/Rejected), plus a flow for requesting approval on a new path — the
  "Approvals → Source Approval" sub-page for the **Developer** role only. The "Request
  Approval" modal includes a free-text **justification field** ("Why do you need access to
  this database?") that the developer fills in before submitting. Once submitted, the button
  disappears for that entry (tracked via `requestSent: boolean` on `TableEntry`).

- **`ImpactApprovalPage.tsx`** — kanban board (Approved / Reviewing / Pending columns) for
  Developer impact approvals — the "Approvals → Impact Approval" sub-page for the **Developer**
  role only. The **Submit Impact Approval** modal collects: team name (required), team leads
  (1..\*, list editor), RR number (required), data tables (0..\*), and impact description
  (required). On submit transitions to a success confirmation screen; the new card appears in
  the Pending column. Sub-components `FieldLabel` and `ListEditor` are defined within the file
  (same pattern as `BusinessApprovalPage.tsx`). `ImpactCard` shows RR number, truncated
  description, table count badge, and lead email.

- **`MyTeamsPage.tsx`** — full-width page (no `max-w` constraint) for creating and managing
  saved team templates. Teams are sourced from `useTeams()` (backend-persisted) and passed
  down as props from `App.tsx`. Create/delete actions call `useCreateTeam` / `useDeleteTeam`
  mutations. The saved-teams grid uses `grid-cols-3 xl:grid-cols-4`.

- **`TeamMembersPage.tsx`** — generic "add team member emails" form (`teamName` prop),
  with basic email validation.

- **`MyApprovalsPage.tsx`** — full-page approval inbox for the Developer role (Dashboard
  section sidebar → "My Approvals"). Owns its own `INITIAL_DATABASES` sample data (three
  `OwnedDatabase` entries). Five tabs:
  - **Tables Owned** — summary cards per database with pending / approved / denied count badges.
  - **Approvals Pending** — flat list of all pending access requests across all databases.
    Each row shows requester, RR ID, justification quote, and **Approve** / **Deny** buttons.
    Deny opens `DenyReasonModal`: requires a non-empty reason before the "Deny Access" button
    is enabled; the reason is stored on the request.
  - **Approvals Given** — flat list of resolved requests (approved + denied). Denied rows
    display the stored reason in a red callout box.
  - **Impact Approvals** — 12 mass-notify notifications across 6 teams (from a single RR),
    grouped by team with divider headers. Each row has **Acknowledge** and **Escalate** buttons
    for pending notifications; statuses are `pending | acknowledged | escalated`. Tab label
    shows a live pending count badge.
  - **ARB Approval** — cards per scheduled Architecture Review Board meeting, showing
    date/time/format (Virtual/In-Person)/attendees/agenda. The **Approve** button is locked
    (`disabled`) until `new Date() >= new Date(meeting.meetingIso)` — real-time check on each
    render. One meeting is already past (approve enabled); one is future (locked).
  The pending count badge on the "Approvals Pending" tab label updates live as requests are
  resolved. A global pending count badge is shown in the page header.

- **`SuperAdminPage.tsx`** — system-wide overview dashboard for the `admin` role (`admin-overview`
  page key). Components:
  - **Gold header** with "SUPER ADMIN" badge and a session override counter.
  - **5 stat cards**: Total RRs, Active, Completed, Rejected/Failed, Emergency — computed live
    from local RR state.
  - **Quick-action strip** (rendered only when relevant): shows Privacy pending count + "Approve
    all" button, TOPs pending count + "Approve all" button, Deploy ready count + "View" link.
    Bulk-approve buttons mutate all matching rows in one click.
  - **Filter chips** (All / Active / Completed / Rejected / Emergency / Pending) + **search
    input** filtering by RR ID, title, or owner.
  - **RR table** — 12 RRs across all teams. Privacy, TOPs, and Deploy columns are clickable
    inline badge-pickers: clicking a badge opens a `PickerDropdown` (fixed overlay to close on
    outside click) with available status options; selecting one updates local state. Overridden
    cells show a small pencil icon. A footer shows the total override count for the session.
  - **Stage progress bar** (`StageBar`) — compact 5-step bar showing pipeline position
    (Submitted → Privacy → TOPs → Deploy → Done).
  Admin is treated as a reviewer role (`isReviewerRole` in `App.tsx`), so they can open
  individual RR documents in reviewer mode via Release Pipeline or RR Status links.

### Team / management dashboards

- **`RRDevTeamPage.tsx`** — Developer role's Task Manager: filterable table (`RRTable`
  from `RRTeamManagerPage.tsx`) of RRs assigned to the dev team, with status filter chips.
  The **"New RR"** header button calls the `onNewRR` prop (passed from `App.tsx`) to navigate
  to `rr-form`.

- **`RRTeamPage.tsx`** — RR Team role's own RR list, same `RRTable` component, sample data
  scoped to the RR Team.

- **`RRTeamManagerPage.tsx`** — RR Manager's team-overview page, titled **"RR Status"** in
  the UI (sidebar label and page heading). Defines and exports the shared `RRTable` component
  (status badges, completion bars, owner/eta/rrTeamMember columns, 5-row pagination with
  Prev/Next controls) used by `RRDevTeamPage` and `RRTeamPage`. No capacity sidebar; no "New
  RR" button. The `RRItem` type includes a `rrTeamMember: string` field shown for all
  non-unassigned rows (unassigned shows "—"). `RRTable` accepts an optional `filterKey` prop
  to reset pagination when the filter changes.

- **`RRManagementPage.tsx`** — high-level RR management dashboard: stat cards (`StatCard`)
  summarizing counts by status, plus quick links (`onNavigate`) into other pages.

- **`ReleasePipelinePage.tsx`** — release pipeline tracker: a larger table of RRs with
  Privacy / TOPs / Deployment status columns, an **RR Team Member** column, and filter chips.
  SLA tracking (breach badges, red row highlighting, Escalate button, SLA stat card) has been
  removed.

## `src/app/components/shared/`

- **`FormPrimitives.tsx`** — shared presentational building blocks used across all RR form
  and document pages. Import from here; never copy-paste primitives into page files.
  Exports:
  - `Field` — label + optional required/hint + optional flag button wrapper.
  - `FormSectionHeader` — numbered blue badge + title + subtitle + optional collapse toggle.
    Still used for static headers; page-level tab navigation uses `SectionTabs` instead.
  - `SectionTabs` — pill-style horizontal tab bar. Dark `bg-neutral-900` container with
    `bg-neutral-700` active pill. Used by `RRFormPage`, `RRDocumentFullPage`, `MinorRRPage`,
    and `BugFixRRPage` to replace numbered scrolling sections with single-section tab views.
  - `AutomatedField` — read-only row with "Automated" green badge.
  - `TextArea` — textarea with optional min-char validation and live counter.
  - `EditableTable` — add/remove row table with inline inputs.
  - `UploadZone` — drag-and-drop file upload area.
  - `ScreenshotCard` — image upload card with aspect-ratio preview placeholder.
  - `CompletionBar` — thin progress bar + percentage label.
  - `RegularisedByTopsSection` — Yes/No toggle + reasoning textarea for the "Regularised by
    TOPs?" feature. Rendered at the bottom of Normal RR, Minor RR, and Bug Fix RR document
    forms (author mode only). When `value` is `true`, the parent page switches its `stages`
    prop on `RRPageShell` to `STAGES_TOPS_REGULATED` (Privacy → TOPs → RR Team).

- **`RRPageShell.tsx`** — layout shell wrapping all RR document/form pages. Provides the
  submit-footer, side-by-side split view, and reviewer mode scaffolding via `DocumentSubmitFooter`.

## `src/app/components/ui/`

Standard **shadcn/ui** component library (Radix UI primitives + Tailwind styling) — buttons,
dialogs, dropdowns, tables, tabs, sidebar primitives, charts, form controls, etc. These are
generic, reusable building blocks vendored into the project; most page-level components in
`pages/` build their own bespoke markup rather than using these, but they're available for
new UI work. `ui/utils.ts` provides the `cn()` class-merging helper used across these
components.

## `src/app/components/figma/` & `src/app/imports/`

- **`figma/ImageWithFallback.tsx`** — `<img>` wrapper that falls back to a placeholder if the
  source fails to load (Figma-export helper).
- **`imports/svg-svkvdgwod6.ts`** — raw SVG path data exported from Figma (used by the logo).
- **`imports/Frame760.tsx`** — a Figma-exported frame component (logo assembly), largely
  superseded by the inline `InterfacesLogo` in `IconNavigation.tsx`.

## `src/styles/`

- **`index.css`** — entry point: imports Tailwind, `tw-animate-css`, `default_theme.css`,
  `globals.css`.
- **`tailwind.css`**, **`globals.css`**, **`default_theme.css`**, **`theme.css`** — Tailwind
  config/source globs and CSS custom-property design tokens (colors, radii, etc.) for the
  dark theme.
- **`fonts.css`** — currently empty (Lexend is referenced via Tailwind arbitrary font-family
  classes rather than `@font-face` here).

## Key cross-cutting concepts

- **Roles** (`UserRole`): `developer`, `pdm`, `rr-manager`, `rr-team`, `privacy`, `tops`, and
  `admin`. Role determines which `IconNavigation` items and `DetailSidebar` content are visible.
  `developer` and `pdm` share the same landing/routing behavior (both land on `RRDashboardPage`)
  but have **distinct sidebar scopes**:
  - `developer` — Approvals: Source, Impact; Identifiers: User Story ID (+ ARB Number for Normal RR)
  - `pdm` — Approvals: Business, Ranger Policy, Retention; Identifiers: Feature ID (+ Use Case Number for Normal RR)
  `admin` lands on `SuperAdminPage` (`admin-overview`). It is treated as a reviewer role in
  `App.tsx` (`isReviewerRole`), so it can open individual RR documents in reviewer mode. The
  `admin` user is upserted on every server startup via `ensureAdminUser()` in `server/db/client.ts`.
- **RR Type** (`RRType`, Developer/PDM roles): `normal`, `minor`, `bug-fix`. State lives in
  `App.tsx` and is selected via the segmented control **in the RR Dashboard toolbar** (not
  the sidebar). Controls which page "RR Document" routes to (`rr-document-full` / `minor-rr` /
  `bug-fix-rr`), and whether the secondary identifier is shown (Normal RR shows it; Minor RR
  and Bug Fix hide it — ARB Number for developer, Use Case Number for pdm).
- **Styling conventions**: dark backgrounds (`bg-[#000000]` / `bg-neutral-9xx`), blue accent
  `#2563eb` for primary actions/active states, Lexend font via arbitrary Tailwind classes,
  small uppercase/neutral labels (`text-[11px] text-neutral-500`), and consistent
  `EditableTable` / `UploadZone` / `ScreenshotCard` / `AutomatedField` / `SectionTabs`
  patterns reused across document pages via `shared/FormPrimitives.tsx`.
- **Form/document section navigation**: all RR form and document pages use `SectionTabs`
  (pill bar, one section visible at a time) rather than long numbered scrolling pages. Do not
  re-introduce `FormSectionHeader` with numbers as top-level navigation in these pages.
