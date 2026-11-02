# RR Portal: Solution Design

**Release Request automation on Databricks**

| | |
|---|---|
| Document | Solution design (architecture, functionality, data, security, operations) |
| Version | 2.0, 2026-11-02 |
| Status | Reflects the system deployed on 2026-11-02 (`main`, commit `37ef22a` and later) |
| Replaces | v1 of 2026-09 (kept in `archive/SOLUTIONS_DESIGN_v1_2026-09.md`), which described Vercel dual hosting and the SQL Warehouse as the database; both are gone |
| Where to start coding | Repository `README.md`, then `docs/HANDOVER.md` |

Items marked **(not built)** are designed but not implemented. Items marked **(unverified)** are implemented but were not proven on the deployed system.

---

## 1. Introduction

### 1.1 Purpose
This document describes what the RR Portal does, how it is built, and why, in enough detail for a new engineer to extend it and for a reviewer to assess it. It covers the business problem, users, functionality, architecture, data, AI subsystem, analytics, security, deployment, risks and the roadmap.

### 1.2 Scope
In scope: the web application (React frontend, Node API), the AI service (`rr-agent`), the Lakebase database, the analytics pipeline and dashboards, and the Databricks deployment. Out of scope: Azure DevOps, DataKatalogam and the production pipelines themselves; the portal tracks releases of those, it does not run them.

### 1.3 Glossary
**RR**: Release Request. **ARB**: Architecture Review Board number. **Use Case**: the business initiative an RR belongs to. **TOPs**: the team that executes deployments. **Gate**: a point where a named role must approve before the RR moves on.

---

## 2. Business problem and solution

### 2.1 The problem
Releasing a data pipeline was a manual, multi-system process. A work item lived in Azure DevOps, use-case and ARB linkage in DataKatalogam, the release document was written offline, and approvals were chased by email. Three problems followed:

1. **No single status.** Nothing recorded who held an RR, how long it had waited, or why it was sent back. Escalation meant pinging people for a week.
2. **Late, manual validation.** Incomplete submissions were caught late and bounced, repeating the review cycle.
3. **Slow, error-prone authoring.** The release document was assembled by hand from several systems, with copied table names and identifiers that drifted.

### 2.2 The solution
A role-based portal in which:

- every RR is a record with a typed form and document, owned by named people;
- a **fixed review chain** (RR Team, Privacy, TOPs) is enforced by the server, and every state change is attributed and timestamped;
- reviewers **flag individual fields** and send the RR back; the developer must change each flagged field before replying;
- **post-deployment follow-up** is tracked as real steps with owners;
- an **AI assistant** drafts and validates the paperwork, but a person always accepts;
- **dashboards** show where every RR is waiting, who holds it and what is past its target.

### 2.3 Success criteria
- Every RR has one authoritative status, queryable at any time.
- No stage transition without server-side role authorisation.
- Every transition and chat message is attributed and timestamped.
- Time to a first draft of an RR's core fields is minutes, not hours.
- Managers can see queue ageing and overdue RRs without asking anyone.

### 2.4 Assumptions and constraints
- One Databricks workspace on **Free Edition**: no SSO or SCIM, non-commercial use, idle apps and database compute stop. This blocks per-user identity forwarding to Databricks services (section 10.4).
- The portal's eight roles are its own accounts, with one demo user per role.
- No message queue or job runner: requests are synchronous; the AI streams over SSE.
- Analytics shows generated demo RRs by default (section 9.4).

---

## 3. Users and roles

| Role | Responsibility | Main actions | Approval authority |
|---|---|---|---|
| `developer` | Authors technical content | Create RRs, fill form and document, answer flagged fields, request source/impact approvals, use the AI assistant, manage teams | None |
| `pdm` | Authors business content | Feature ID, Use Case Number, business and Ranger-policy approvals | None (post-deployment: data dictionary step) |
| `rr-team` | First review gate | Review every RR; approve, reject or flag fields | Stage `rr-team`; post-deployment verification, validation, close |
| `privacy` | Privacy gate | Privacy checklist, PII findings | Stage `privacy` |
| `tops` | Deployment sign-off | Record deployment details (CR number, executor, window); approve | Stage `tops` |
| `rr-manager` | Oversight | All RRs, release pipeline, deployments, manager analytics | Stage `rr-team` (shared) |
| `data-engineer` | Post-deployment | Entity linking after release | Stage `entity_linking` |
| `admin` | Super admin | Everything, plus the full analytics dashboard | All stages |

**RACI for the review chain**

| Activity | developer | pdm | rr-team | privacy | tops | rr-manager | data-engineer | admin |
|---|---|---|---|---|---|---|---|---|
| Create RR, fill form and document | R/A | R/A | C | I | I | I | I | I |
| Approve stage `rr-team` | I | I | R/A | I | I | R/A | I | A |
| Approve stage `privacy` | I | I | I | R/A | I | I | I | A |
| Approve stage `tops` | I | I | I | I | R/A | I | I | A |
| Post-deployment steps | I | R (dictionary) | R (verify, close) | I | I | I | R (linking) | A |

(R responsible, A accountable, C consulted, I informed.) The stage-to-role map is the `STAGE_ROLES` table in `server/middleware/auth.ts`, backed by the `stage_role_permissions` table, which the server loads at startup.

---

## 4. Functional overview

### 4.1 RR lifecycle

```mermaid
flowchart LR
  A[Draft<br/>developer] --> B[Submit<br/>release-form gate]
  B --> C[RR Team review]
  C --> D[Privacy review]
  D --> E[TOPs review<br/>and deployment details]
  E --> F[Deployed]
  F --> G[Post-deployment steps<br/>verify, link, dictionary, validate, close]
  C -. flag fields .-> A
  D -. flag fields .-> A
  E -. flag fields .-> A
```

1. **Draft.** The developer creates an RR (type Normal, Minor or Bug Fix), fills the RR Form and RR Document, links a Use Case and ARB, and builds the team.
2. **Submit and the release-form gate.** The RR number (`display_id`) is not issued on save. It is minted when the completeness check passes at `POST /rrs/:id/submit`. The check is server-side.
3. **Review chain.** Stages run in order `rr-team`, `privacy`, `tops`. Each stage is `pending`, `reviewing`, `approved` or `revise`, and each change is written to an append-only transition log.
4. **Revision loop.** A reviewer flags specific fields with comments. The portal stores a **snapshot** of each flagged value. The developer can reply "changed" only when the value now differs from the snapshot; the reviewer then sees the earlier flag beside the new value, and Approve is disabled while fields remain flagged.
5. **Deployment.** TOPs records the CR number, executor and window. Deployment steps are tracked individually.
6. **Post-deployment.** Pipeline verification (RR Team), entity linking (Data Engineer), catalog data dictionary (PDM), validation and close (RR Team).

### 4.2 Feature list

| Area | Features |
|---|---|
| Authoring | RR Form (7 tabs), RR Document (7 sections: introduction, data paths, table information, data flow diagram, delivery checklist, execution steps, test results), Minor RR and Bug Fix RR variants, attachments stored in the database, derived and automated fields |
| Identifiers | Use Case and ARB registries, an RR number ledger, Feature ID and User Story ID; reuse is detected, not silently allowed |
| Review | Role-scoped reviewer pages, privacy checklist, PII findings, field-level flags with snapshots, previous-round panel, notifications that open the RR at the flagged field |
| Collaboration | Per-RR chat with full history, file sharing and a Files tab, a flow timeline with "You are here", saved teams |
| Source and impact approvals | Source access requests (justification required, denial needs a reason), impact and business approvals; Source Approvals status shown on the RR Dashboard |
| AI assistant | One chat that drafts section cards, answers questions from the saved RR, validates before submission, summarises, and warns about duplicate RRs |
| Deployment | TOPs deployment details, deployment steps, post-deployment tracking |
| Oversight | RR Status, Release Pipeline, Deployments, Analytics (embedded dashboards), Super Admin overview |
| Protection | PII masking before storage, row-level security, rate-limited login |

### 4.3 Screens by role
The sidebar is data-driven (`src/app/components/sidebar/sidebarConfig.tsx`). Developer and PDM see Task Manager, My Teams, My Approvals and the RR task view (Approvals, Identifiers, RR Form, RR Document, RR Assistant). RR Team, Privacy and TOPs see their review queue and RR Status. RR Manager sees RR Status, Release Pipeline, RR Validation, Deployments and Analytics. Data Engineer sees Deployments. Admin sees Admin Overview, Release Pipeline, RR Status and Deployments. Screenshots are in `docs/images/`.

---

## 5. Architecture

### 5.1 Style
A modular monolith (one Node API) plus one AI microservice. The AI service is separate because it needs a different runtime (Python and LangGraph), has long-running calls and has its own authentication boundary. Everything else shares one process because there is no scaling need that justifies more.

### 5.2 Deployed architecture

```mermaid
flowchart TB
  classDef user fill:#ffffff,stroke:#334155,color:#0f172a
  classDef app fill:#ffe4dc,stroke:#ff3621,color:#3a0f08
  classDef lakebase fill:#d3f4ee,stroke:#0e9f8e,color:#06322d
  classDef uc fill:#e8e1ff,stroke:#6d4aff,color:#1d1252
  classDef sql fill:#dbeafe,stroke:#1f6feb,color:#0b2a5b
  classDef ai fill:#ffe0f0,stroke:#d6247f,color:#4a0a2a
  classDef bi fill:#fff1c2,stroke:#c79100,color:#3d2c00
  classDef plat fill:#e5e9f0,stroke:#475569,color:#111827
  classDef ext fill:#f3f4f6,stroke:#6b7280,color:#111827,stroke-dasharray:5 4

  B["Browser<br/>React app, 8 roles"]:::user
  subgraph DBX["Databricks workspace"]
    PROXY["Apps front door<br/>workspace sign-in"]:::plat
    PORTAL["rr-portal<br/>Node + Hono API<br/>serves the React build"]:::app
    AGENT["rr-agent<br/>FastAPI + LangGraph"]:::app
    PG[("Lakebase Postgres<br/>schema rr_portal<br/>system of record")]:::lakebase
    CK[("Draft checkpoints")]:::lakebase
    LLM["Model Serving<br/>Llama 3.3 70B"]:::ai
    BR["Bronze<br/>change history"]:::uc
    SI["Silver views"]:::uc
    GO["Gold views"]:::uc
    WH["SQL Warehouse<br/>serverless"]:::sql
    D1["Admin dashboard"]:::bi
    D2["Manager dashboard"]:::bi
    SEC["Secrets, service principals,<br/>asset bundle"]:::plat
  end
  GH["GitHub Actions<br/>or CLI from a laptop"]:::ext

  B --> PROXY --> PORTAL
  PORTAL -- "row-level security" --> PG
  PORTAL -- "app to app, user token" --> AGENT
  AGENT --> LLM
  AGENT --> CK
  AGENT -- "duplicate check" --> PG
  AGENT -- "table search" --> WH
  PG -- "change feed ~15 s" --> BR --> SI --> GO
  GO --> WH --> D1
  WH --> D2
  PORTAL -- "demo RR table" --> WH
  B -- "embedded" --> D1
  GH --> SEC
  SEC -.-> PORTAL
  SEC -.-> AGENT
```

### 5.3 Components

| Component | Technology | Responsibility |
|---|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind v4, shadcn/ui, React Query, Carbon icons | All screens; talks only to the portal API |
| `rr-portal` | Node 22+, Hono, `pg`, `jsonwebtoken`, Zod | REST API, auth, role checks, business rules, serves the built frontend, proxies `/agents/*` |
| `rr-agent` | Python, FastAPI, LangGraph, `langchain-databricks`, psycopg | Drafting, chat, validation, summaries, duplicate check |
| Lakebase | Managed Postgres | Operational data, LangGraph checkpoints |
| Model Serving | Llama 3.3 70B (pay-per-token) | Language generation |
| Unity Catalog and SQL Warehouse | Catalog `rr_analytics` on S3 | Analytics storage and queries |
| AI/BI Dashboards | Lakeview | Manager and admin analytics |
| Deployment | Databricks Asset Bundle, GitHub Actions | Reproducible deploys |

### 5.4 Key design decisions

| Decision | Alternative rejected | Reason |
|---|---|---|
| Lakebase (Postgres) as the system of record | SQL Warehouse over the Statements REST API | Transactions, low latency, row-level security, no cold-start stalls |
| Row-level security as a read backstop | Application-only filtering | A route that forgets a filter returns nothing instead of leaking |
| Separate AI service, called server to server | In-process LLM calls from Node | Python ecosystem, long calls, separate auth boundary; the browser cannot complete the Apps login flow |
| LangGraph state machine | Plain prompt loop | Needs a human pause per section and durable state |
| Agent proposes, user applies | Agent writes to the database | The human gate is real because the agent has no write path |
| Own JWT login | Databricks SSO | Free Edition does not offer SSO |
| Chat by 2 to 5 second polling | SSE or LISTEN/NOTIFY | Correct without a pub/sub layer at this scale |
| Analytics as views over a change feed | Batch ETL | Always current, no scheduler; adequate at this size |

---

## 6. Data architecture

### 6.1 Operational database (Lakebase, schema `rr_portal`)
Around 66 tables and views, created by `db/migrations/0001` to `0011` (there is no 0005). Normalised, with typed columns instead of the original JSON blob.

| Group | Tables (examples) |
|---|---|
| Identity | `users` (8-role check constraint, bcrypt hashes), `rr_members` |
| RR core | `rrs` (typed columns, `rr_type`, ETA as DATE), `rr_document_sections`, `rr_use_cases`, `rr_related_links`, `rr_work_item_links` |
| Document content | One child table per repeatable list: `rr_source_table_rows`, `rr_final_table_rows`, `rr_job_mapping_rows`, `rr_dag_file_rows`, `rr_data_path_rows`, `rr_kafka_topic_rows`, `rr_es_index_rows`, `rr_reconciliation_rows`, `rr_cicd_rows`, `rr_kpi_rows`, `rr_steps`, `rr_impacted_table_rows`, `rr_delivery_artifact_rows` and others |
| Files | `rr_attachments`, `rr_attachment_blobs` (bytes in the database) |
| Review | `rr_approval_stages`, `rr_stage_transitions` (append-only), `rr_current_state` (snapshot), `stage_role_permissions`, `notifications`, `notification_user_state` |
| Deployment | `tops_deployment_info`, `rr_deployment_stages`, `rr_deployment_transitions`, `rr_live_tracker` |
| Registries | `use_cases`, `arbs`, `id_counters`, `id_ledger`, `rr_use_case_link`, `arb_numbers` |
| Collaboration | `chat_messages`, `saved_teams`, `saved_team_members` |
| Approvals | `approval_requests`, `source_access_requests`, `impact_notifications`, `owned_databases`, `arb_meetings`, `bcr_codes` |
| AI | `rr_summaries`, `rr_index_content` (queue for search indexing), `rr_search_threads`, `rr_search_turns`, `rr_search_results` |

The full design and rationale are in `LAKEBASE_SCHEMA.md`; the entity-relationship diagram is in `docs/diagrams/erd.mmd`.

### 6.2 Data rules worth knowing
- **Status is derived, never typed.** An RR's status comes from its stages; every change is appended to `rr_stage_transitions` with actor and time (the actor is null for system actions).
- **The RR number is earned.** `display_id` is minted at submit, after the gate, and recorded in a ledger so identifiers are never reused by mistake.
- **Dates.** ETA and deployment dates are `DATE`; the driver returns them as `YYYY-MM-DD` strings to avoid time-zone shifts.
- **Idempotency.** Migrations use `IF NOT EXISTS`; boot-time seeding is "seed if empty".

### 6.3 Row-level security
Each request runs in one transaction that sets `app.current_user_id` and `app.current_role`. Policies (migration 0003) restrict `SELECT` on `rrs` and about 28 child tables to RRs the caller may see. Writes are authorised in application code (`canModifyRR`, `canApproveStage`). Tables owned by a user rather than an RR (approvals, notifications) are filtered in code.

### 6.4 PII handling
Sample-data tables in the RR Document are masked by the API before they are written (`server/lib/maskDocument.ts`, definitions in `shared/pii.ts`), and the author receives a masking report. The frontend also scans for PII client-side (`src/lib/piiScan.ts`). Analytics layers exclude passwords, emails and file bytes.

---

## 7. API surface

All routes except `POST /auth/login` require a token (`X-RR-Token`, with `Authorization: Bearer` as a fallback). The portal checks the JWT, then the role, then data scope.

| Router | Main endpoints |
|---|---|
| `/auth` | `POST /login`, `GET /me` |
| `/rrs` | `GET /`, `GET /stats`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`, `POST /:id/submit`, `POST /:id/resubmit`, `GET /:id/gate`, `GET /:id/stages`, `PATCH /:id/stages/:stageId`, `POST /:id/summary/generate`, `GET /:id/summary`, `POST /:id/summary/signoff` |
| `/rrs/:id/...` | attachments, document context, chat messages, TOPs info |
| `/registry` | Use Cases, ARBs, number ledger |
| `/deployments` | Deployment and post-deployment tracking |
| `/teams`, `/arb`, `/notifications` | Saved teams, ARB data, role-scoped notifications |
| `/approval-requests`, `/my-approvals` | Outbound requests; inbound approvals (the latter is unwired, see section 12) |
| `/analytics` | `GET /dashboards` (the dashboard for the caller's role), `GET /demo-rrs` |
| `/agents/*` | Proxy to `rr-agent` (stream, resume, chat, validate, summarize, checkpoints, restore) |
| `/health` | Liveness; does not wait for the database |

On a cold start the API answers `/health` immediately and holds login for up to eight seconds while the database initialises.

---

## 8. AI subsystem (`rr-agent`)

### 8.1 What it does
Drafts the RR as cards from a plain-English brief, answers questions about the saved RR, validates a document as a chosen reviewer, summarises an RR for search, and warns about duplicates. It never writes to the database.

### 8.2 The graph

```mermaid
flowchart LR
  G[ground] --> D[draft_all] --> R[review_loop]
  R -- sections pending --> R
  R -- history long --> C[compact] --> R
  R -- all accepted --> A[approvals_start]
  A --> P[privacy_stage]
  A --> T[rr_team_stage]
  A --> O[tops_stage]
```

Sections are `task_details`, `identifiers`, `use_case`, `deployment` and `delivery`. `review_loop` uses `interrupt()` to wait for the person; state is checkpointed to Lakebase after every step so a draft survives restarts. History above a threshold is summarised by `compact`.

### 8.3 Grounding and prompts
`ground` searches Unity Catalog for related tables and checks Lakebase for duplicate RRs; failure degrades to empty results rather than blocking. Prompts carry the allowed values for enum fields, today's date and the fields that take hours.

### 8.4 Guardrails
1. The agent has no write path; only the user's Apply saves a card.
2. `src/lib/agentToRR.ts` refuses identifiers not in the brief, ARBs not in the registry, past ETAs and unmatched enum values.
3. Validation findings are cleaned and cross-checked against deterministic required-field gaps.

### 8.5 Endpoints and auth
`POST /agents/stream` (SSE), `/resume`, `/chat`, `/validate`, `/summarize`, `GET /agents/checkpoints/{thread}`, `POST /agents/restore`. The portal proxies these, forwarding the caller's JWT; `rr-agent` verifies it. The proxy allows 60 seconds for the agent to start responding.

### 8.6 Operations
Mock mode (no host or `DATABRICKS_MODEL=mock`) returns canned answers for CI and offline work. The deployed agent uses its service principal (OAuth M2M); no static token is configured. MLflow tracing is disabled in production because synchronous export stalled responses. Thread ownership and rate-limit buckets are in process memory.

---

## 9. Analytics

### 9.1 Pipeline
Lakebase change feed to Unity Catalog catalog `rr_analytics` (external S3 storage), then:

| Layer | Content |
|---|---|
| Bronze | `lb_<table>_history` tables: every row version with change type, LSN and timestamp |
| Silver (views) | Latest non-deleted row per key, UUIDs as text, sensitive columns dropped |
| Gold (views) | `fact_rr`, `fact_stage_status`, dimensions, ready for dashboards |

SQL: `analytics/silver.sql`, `analytics/gold.sql`. Design: `MEDALLION_DESIGN.md`. Storage and feed setup: `ANALYTICS_STORAGE_SETUP.md`.

### 9.2 Dashboards
Two published AI/BI dashboards generated by `analytics/build_dashboard.py`: **RR Analytics v2** for the Super Admin (Overview, Teams and queues, Quality, After deployment, RR detail) and **RR Analytics, RR Manager** (Overview, Teams and queues, After deployment). A published dashboard shows all its pages, so each role gets its own; `/analytics/dashboards` returns the one for the caller's role.

### 9.3 Insights provided
In-flight and overdue RRs, at-risk RRs (ETA within seven days and not approved), queue ageing per team with wait-time buckets, review time per team and reviewer, approvals per week, planned deployment proximity, ETA slip, handled versus waiting, post-deployment follow-up ageing, and an RRs-to-chase list.

### 9.4 Demo data
`analytics/seed.py` writes generated RRs into a parallel `bronze_seed` schema flagged `is_seed`. Dashboards currently filter to seed rows. Removing the `f.is_seed` conditions in the generator shows real RRs.

---

## 10. Security

### 10.1 Authentication
Username and password, bcrypt-hashed. A signed JWT (HS256 with `JWT_SECRET`; RS256 when keys are provisioned; HS256 still accepted during rollout) carries user id and role, with a seven-day expiry, kept in `localStorage`. The Databricks Apps proxy strips `Authorization`, so the token is sent as `X-RR-Token`. Login is rate-limited and hashes a dummy password for unknown users to avoid revealing which usernames exist.

### 10.2 Authorisation
Three layers: route middleware (`requireAuth`, `requireRole`), business rules in handlers (`canModifyRR`, `canApproveStage`), and Postgres RLS for reads. The `users.role` column has a check constraint.

### 10.3 Threats and mitigations

| Threat | Mitigation |
|---|---|
| Token theft | HTTPS only; seven-day expiry (no revocation list); RS256 option |
| Privilege escalation | Server-side role checks; role from the signed token, never the client |
| Cross-RR data leak | RLS backstop plus application scoping |
| Credential reuse by the AI | Agent has no write path; outputs validated |
| Raw PII stored | Masking before write; report to the author |
| Username enumeration, brute force | Constant-time dummy hash; rate limit |
| Secrets in source | Secret scope `rr-portal`; `.env` gitignored; templates only |

### 10.4 Identity and platform limits
Calls to Model Serving and Unity Catalog run as the app's service principal, not as the end user. True per-user identity needs Databricks SSO, which Free Edition lacks (`AI_PLATFORM_MIGRATION.md`). Unity Catalog cannot separate the portal's eight roles; the portal enforces them.

### 10.5 Known security gaps
Demo credentials are shown on the login screen. The login rate limiter and agent rate buckets are in process memory, so they reset on restart and would not be shared across instances. The CI deploy credential is a personal access token that expires.

---

## 11. Deployment and operations

### 11.1 Environments
One workspace, two Databricks Apps (`rr-portal`, `rr-agent`), one Lakebase project (`rr-portal-lakebase`, branch `production`). Local development uses the same Lakebase and optionally a local agent in mock mode.

### 11.2 CI/CD
GitHub Actions (`.github/workflows/ci.yml`): type-check, frontend tests, backend tests (non-blocking, they need a database), agent contract tests, build (frontend plus a single esbuild server bundle), then on `main` only `databricks bundle deploy` and `bundle run` for both apps. Secrets: `DATABRICKS_HOST`, `DATABRICKS_TOKEN`. The deploy token is a personal access token and must be rotated before it expires (`README.md`, "Deploy"). The same bundle can be deployed from a laptop with the CLI.

### 11.3 Configuration
Portal: `JWT_SECRET`, `ALLOWED_ORIGINS`, `LAKEBASE_*`, `AGENT_APP_URL`, optional `DATABRICKS_HOST`, analytics ids. Agent: `JWT_SECRET`, `DATABASE_URL`, `DATABRICKS_HOST`, `DATABRICKS_MODEL`, `DATABRICKS_SQL_PATH`, `DATABRICKS_SCHEMA`. Templates: `.env.example`, `rr-agent/.env.example`.

### 11.4 Operational runbook (short)
- **Cannot reach the database, SQLSTATE 28000:** check `status.disabled` on the Lakebase endpoint with `databricks postgres get-endpoint`; re-enable with update mask `spec.disabled`.
- **App unreachable:** Free Edition stopped it; `databricks bundle run <app>`.
- **Agent 401/403 after deploy:** grant its service principal *Can Query* on the endpoint and *Can Use* on the warehouse.
- **Deploy fails with 403 invalid token:** rotate the CI token.
- **Analytics feed stalled:** check the Lakebase change-feed status, the endpoint, and the IAM policy on the role.

---

## 12. Non-functional characteristics

| Area | State |
|---|---|
| Performance | A keep-alive connection pool and a single-round-trip request context cut about 40% of fixed per-request cost. `GET /rrs/:id/gate` takes about 2.5 seconds locally. First request after idle pays a database wake-up. |
| Scalability | One instance of each app is enough for the current user count. In-memory rate limits and agent thread state would need a shared store (Lakebase) before running more instances. |
| Availability | Free Edition stops idle apps and may disable the database endpoint; recovery is manual (section 11.4). No failover. |
| Observability | Server logs and the agent's audit logger. Tracing is disabled. There are no latency or quality metrics for the AI features. |
| Maintainability | TypeScript end to end on the web side; 113 frontend tests, 34 agent tests, server integration tests, Playwright suites. Docs index in `docs/README.md`. |
| Compliance | Attributed, append-only transition history; masked PII; no formal compliance claim. |

---

## 13. Testing

| Level | Tooling | Notes |
|---|---|---|
| Frontend unit | Vitest | 113 tests: patch mapping, PII scan, sidebar config, revision logic, table data |
| Server | Vitest | Role checks, masking and stage detail run offline; auth, RRs and teams suites need a live database |
| Agent | pytest | 34 tests offline in mock mode: contracts, validation guardrails, chat page correction, UC helpers |
| End to end | Playwright (`e2e/`, `e2e-live/`) | Auth, navigation, form validation, persistence; live scripts for masking, revision loop and template fields |
| Real-model path | Manual | Not covered by CI |

---

## 14. Risks and technical debt

| ID | Item | Impact | Mitigation or next step |
|---|---|---|---|
| R1 | Lakebase endpoint disabled or suspended | App and agent cannot start | Runbook in 11.4; find what is disabling it |
| R2 | Free Edition limits (no SSO, auto-stop, non-commercial) | No per-user identity; downtime | Paid workspace for production |
| R3 | CI token is a personal access token | Deploys fail at expiry | Service principal with OAuth M2M |
| R4 | In-memory rate limiting and agent thread state | Reset on restart; not multi-instance | Move to Lakebase |
| R5 | No AI observability | Cannot measure quality or latency | Asynchronous tracing; an evaluation set |
| R6 | Migrations not applied by CI | Production schema may lag the code | Add a migration step; confirm current state |
| R7 | Backend integration tests need a database | Red CI job | Postgres service container in CI |
| R8 | Documentation drift | Misleading claims | Dated, verified statements; this document replaces v1 |
| D1 | My Approvals page reads tables nothing writes | Every user sees zeros | Derive from `approval_requests` and the ARB registry (design agreed, not built) |
| D2 | Shared "Submit for Review" footer does nothing outside reviewer mode | Misleading button | Relabel, wire or remove per page |
| D3 | Fixed approval chain | No fast track or reusable groups | Parked until the in-charge confirms chains vary |
| D4 | Dashboards show demo data; embed verified on localhost only | Deployed embed unproven | Approve the portal domain; verify; switch to real data |

---

## 15. Roadmap

1. Smoke-test the deployed system; confirm migrations and service-principal grants in production.
2. Wire My Approvals to real data; fix the shared footer.
3. Keep AI draft state across the Chat and Side by side toggle; add RR Document drafting.
4. Restrict RR chat to the creator, members, reviewers, manager and admin.
5. Vector Search over approved RR summaries (write side exists), AI Gateway, tracing, an evaluation set.
6. Approval groups and an RR-manager fast track, once confirmed.
7. On a paid workspace: Databricks SSO, on-behalf-of tokens, Unity Catalog ABAC.

---

## 16. Alternatives considered

| Area | Chosen | Alternatives | Why |
|---|---|---|---|
| Database | Lakebase | SQL Warehouse REST; self-hosted Postgres | Transactions and RLS without managing a server |
| Hosting | Databricks Apps | Vercel (removed) | One platform, co-located with data and AI; no second deploy path |
| Agent | LangGraph in a Python service | Plain prompt loop; in-process Node calls | Human pause and durable state; ecosystem |
| Realtime | Polling | SSE, LISTEN/NOTIFY | Simpler, enough at this scale |
| Analytics | Views over a change feed | Batch ETL, Lakeflow pipelines | No scheduler; Lakeflow later at scale |
| Auth | Own JWT | Databricks SSO | Not available on Free Edition |

---

## 17. Dependencies

| Dependency | Role | Failure effect |
|---|---|---|
| Lakebase | System of record, checkpoints | Everything stops |
| Model Serving | LLM | AI features error; mock only if configured |
| Unity Catalog, SQL Warehouse | Analytics, table search | Dashboards unavailable; grounding degrades to empty |
| S3 bucket and IAM role | Analytics storage | Change feed stops |
| Databricks Apps | Hosting | Portal and agent unreachable |
| GitHub Actions | CI and deploy | No automated deploys |

Key libraries: React, Vite, TanStack Query, Tailwind, shadcn/ui, Hono, `pg`, `jsonwebtoken`, `bcryptjs`, Zod, FastAPI, LangGraph, psycopg.

---

## Appendix A. Where things are

| Need | Location |
|---|---|
| Setup and run instructions | `README.md` |
| Current state and open work | `docs/HANDOVER.md` |
| Database DDL and rationale | `db/migrations/`, `docs/LAKEBASE_SCHEMA.md` |
| Process background | `docs/RR_PROCESS_MAP.md` |
| Diagrams | `docs/diagrams/`, `docs/ARCHITECTURE_DIAGRAM.md` |
| What was learned | `docs/LEARNINGS.md` |
