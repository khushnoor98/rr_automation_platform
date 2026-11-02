# RR Portal: Release Request automation on Databricks

A role-based web app that takes a data-pipeline **Release Request (RR)** from first draft to production deployment: the form and document the developer fills in, the review chain that approves it, the deployment steps that follow, and the analytics on how long all of it takes. An AI assistant drafts and validates the paperwork.

It runs entirely on Databricks: the code on **Databricks Apps**, the data in **Lakebase** (managed Postgres), the AI on **Model Serving**, and the analytics on **Unity Catalog + SQL Warehouse + AI/BI Dashboards**.

> The application lives in [`internship-UI-main/`](internship-UI-main/). The repo root only holds this README and the CI workflow. Every command below is run from `internship-UI-main/` unless it says otherwise.

---

## 1. The problem it solves

Releasing a data pipeline used to be a manual, email-and-spreadsheet process: a developer wrote a release document, chased the RR team, Privacy (InfoSec) and TOPs for sign-off, then deployed and told everyone. Nobody could see where an RR was waiting, why it was sent back, or how long reviews took.

The portal makes that process one tracked flow:

1. The **developer** drafts an RR (with AI help), links it to a Use Case and an ARB number, and fills the RR Form and RR Document.
2. The RR is **reviewed in a fixed chain** (RR Team, then Privacy, then TOPs). A reviewer can approve, reject, or **flag specific fields** and send the RR back; the developer must actually change each flagged field before replying.
3. Once approved, the **deployment** is tracked step by step, including post-deployment follow-up by the data engineer.
4. The **RR Manager and Super Admin** see where every RR is waiting, who holds it, and what is past its target date, in embedded Databricks dashboards.

Process background and the as-is workflow: [`docs/RR_PROCESS_MAP.md`](internship-UI-main/docs/RR_PROCESS_MAP.md).

## 2. Roles and functionality

Log in with a demo account (created automatically on first start). Each role sees a different sidebar.

| Username | Password | Role | What they do |
|---|---|---|---|
| `developer` | `dev123` | Developer | Create RRs, fill the form and document, answer flagged fields, use the AI assistant, manage teams, source/impact approvals |
| `pdm` | `pdm123` | Product / Data Manager | Feature ID, Use Case Number, business and Ranger-policy approvals |
| `rr-team` | `team123` | RR Team | First reviewer: approve, reject or flag fields |
| `privacy` | `priv123` | Privacy | Second reviewer: privacy checklist, PII findings |
| `tops` | `tops123` | TOPs | Final reviewer: deployment details and sign-off |
| `rr-manager` | `mgr123` | RR Manager | Status of all RRs, release pipeline, deployments, manager analytics dashboard |
| `data-engineer` | `data123` | Data Engineer | Post-deployment follow-up steps |
| `admin` | `admin123` | Super Admin | Everything, plus the full analytics dashboard |

These are demo credentials for the portal's own login, not Databricks accounts. Change them before any real use.

**Main features**

- **RR Form, RR Document, Minor RR and Bug Fix RR**: typed forms backed by a normalised schema, with file attachments stored in the database.
- **Review chain with a revision loop**: field-level flags with comments, snapshot of the value at flag time, "changed" can only be answered once the value really differs, notifications that jump to the flagged field, reviewer sees earlier flags beside the new value.
- **AI assistant** (`rr-agent`): one chat that drafts the form sections as cards (applied only when the user clicks Apply), answers questions using the saved RR, validates a document before submission, summarises an RR, and warns about duplicate RRs. Draft progress survives restarts.
- **Registries**: Use Cases, ARB numbers and an RR number ledger, so identifiers are never reused by mistake.
- **PII masking**: raw PII in the RR Document is masked by the API before it is stored; shared definitions in [`shared/pii.ts`](internship-UI-main/shared/pii.ts).
- **Chat and files per RR**: full history, file sharing, a Files tab, and a flow timeline with "You are here".
- **Release pipeline and deployments**: live view of RRs by stage, TOPs deployment details, post-deployment steps.
- **Analytics**: Lakebase change feed to Bronze, Silver and Gold in Unity Catalog, shown in two AI/BI dashboards embedded in the portal (one per role).
- **Security**: JWT auth (HS256, RS256 ready), role checks on every route, Postgres **row-level security** so a route that forgets to filter returns nothing instead of leaking, rate-limited login.

## 3. Architecture in one picture

```
Browser (React)
   │  X-RR-Token (JWT)
   ▼
Databricks Apps front door ──► rr-portal  (Node + Hono API, also serves the React build)
                                   │  row-level security on every request
                                   ├──► Lakebase (Postgres, schema rr_portal)  ◄── system of record
                                   │          │ change feed (CDF, ~15 s)
                                   │          ▼
                                   │    Unity Catalog rr_analytics: Bronze → Silver → Gold  ──► SQL Warehouse ──► AI/BI dashboards
                                   │
                                   └──► rr-agent  (Python FastAPI + LangGraph)  ──► Model Serving (Llama 3.3 70B)
                                              └──► Lakebase (LangGraph checkpoints, duplicate-RR check)
```

- Full colour diagram with numbered flows: [`docs/ARCHITECTURE_DIAGRAM.md`](internship-UI-main/docs/ARCHITECTURE_DIAGRAM.md)
- Why each Databricks component was chosen: [`docs/DATABRICKS_ARCHITECTURE.md`](internship-UI-main/docs/DATABRICKS_ARCHITECTURE.md)
- UML, sequence and data-flow diagrams: [`docs/diagrams/`](internship-UI-main/docs/diagrams/)

## 4. Repository map

```
.github/workflows/ci.yml        CI: type-check, tests, build, then deploy to Databricks on push to main
internship-UI-main/
  src/                          React + TypeScript frontend (Vite, Tailwind v4, shadcn/ui, React Query)
    app/App.tsx                   shell: login gate, sidebar, page router
    app/components/pages/         one file per screen (RR form, document, reviewer pages, dashboards...)
    app/components/agent/         AI assistant UI (chat, draft cards, validation)
    app/components/shared/        form primitives, side rail (chat/files/timeline), revision UI
    app/components/sidebar/       role-based navigation (sidebarConfig.tsx is the source of truth)
    hooks/                        React Query hooks, one per backend resource
    lib/                          api client, auth, agent client + SSE, agent-card → RR patch mapper
    tests/                        Vitest unit tests
  server/                       Node API (Hono), runs on Node 22+ with native TypeScript
    app.ts                        mounts all routers
    index.ts                      entry point: starts server, then inits the DB
    db/                           pg pool + per-request RLS context, seeding, readiness gate
    routes/                       auth, rrs, chat, attachments, approvals, registry, deployments, analytics, agents...
    middleware/auth.ts            JWT, requireRole, which role may approve which stage
    lib/                          PII masking, stage detail, service-principal token for the agent proxy
    scripts/                      one-off ops scripts (apply a migration, mask existing data...)
    test/                         Vitest; auth/rrs/teams tests need a live database
  rr-agent/                     Python AI service (FastAPI + LangGraph)
    app.py                        HTTP endpoints (stream, resume, chat, validate, summarize, checkpoints)
    graph.py                      the LangGraph state machine and prompts
    uc.py                         Unity Catalog table search + duplicate-RR lookup
    databricks_auth.py            OAuth M2M token for the deployed app
    tests/                        pytest, runs offline in mock mode
  db/migrations/                SQL migrations 0001 to 0011, applied in order (there is no 0005)
  analytics/                    Silver/Gold SQL, dashboard generator, demo-data seeder
  e2e/ and e2e-live/            Playwright suites (local, and against live data)
  shared/pii.ts                 PII definitions used by frontend and server
  scripts/build-server.mjs      bundles the API into server/dist/bundle.mjs
  databricks.yml, app.yml       Databricks Asset Bundle + the portal app's config
  docs/                         all documentation (start at docs/README.md)
```

## 5. Run it locally

### Prerequisites

- **Node.js 22 or newer** (the server runs TypeScript natively) and npm
- **Python 3.11 to 3.13** (only for `rr-agent`)
- Access to a **Lakebase (Postgres) database** with the schema applied. This is the one hard requirement: the API refuses to start without it. See "Getting a database" below.
- Optional: the [Databricks CLI](https://docs.databricks.com/aws/en/dev-tools/cli/) (for deploys and dashboards)

### Steps

```bash
git clone https://github.com/shravanidhus31/rr_automation_platform.git
cd rr_automation_platform/internship-UI-main

# 1. Install
npm install
(cd server && npm install)

# 2. Configure the API
cp .env.example .env
#    Fill in JWT_SECRET (openssl rand -hex 32) and the LAKEBASE_* values.

# 3. Start the API (port 3001); it creates demo users on first start
cd server && npm run dev
#    Wait for "Connected to Lakebase" and "Database ready"; check http://localhost:3001/health

# 4. Start the frontend (port 5173), in a second terminal, from internship-UI-main/
npm run dev
#    Open http://localhost:5173 and log in with a demo account.
```

**AI assistant (optional, third terminal)**

```bash
cd rr-agent
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt    # macOS/Linux: .venv/bin/python
cp .env.example .env        # JWT_SECRET must equal the API's JWT_SECRET
.venv/Scripts/python.exe app.py       # port 8000
```

With no Databricks credentials in `rr-agent/.env` it runs in **mock mode** (canned drafts), which is enough for UI work. Set `DATABRICKS_HOST`, `DATABRICKS_TOKEN` and `DATABRICKS_MODEL` to use the real Llama endpoint. On Windows always start it with `python app.py`, never `uvicorn app:app` (uvicorn forces an event loop that psycopg cannot use). Set `DATABASE_URL` to persist LangGraph checkpoints in Lakebase; without it they live in memory.

### Getting a database

The deployed system uses the Lakebase project `rr-portal-lakebase` in the original Databricks workspace (the host is in `app.yml`). Two options:

1. **Use that workspace.** Ask the previous owner to add you, create a Postgres role or mint a short-lived credential for yourself, and put the values in `.env`. This is the fastest route. The workspace is a Databricks **Free Edition** account (no SSO, non-commercial), so check who owns it before relying on it.
2. **Create your own.** Create a Lakebase project, then apply the migrations in order against it:

```bash
cd server
for f in ../db/migrations/*.sql; do
  node --experimental-strip-types --env-file=../.env scripts/apply-migration.ts "$f"
done
```

The server checks that the `rr_portal` schema has tables and tells you to run migrations 0001 and 0002 if not.

### Tests

```bash
npm run type-check                  # TypeScript, frontend
npm test                            # frontend unit tests (113)
cd server && npm test               # API tests; auth/rrs/teams suites need LAKEBASE_* in the environment
cd rr-agent && .venv/Scripts/python.exe -m pytest tests -q     # agent tests (34), offline
npm run test:e2e                    # Playwright against a running local stack
```

## 6. Deploy

Deployment is automatic: pushing to `main` runs `.github/workflows/ci.yml`, which type-checks, tests, builds, then runs `databricks bundle deploy` and `databricks bundle run` for both apps. It needs two repository secrets, `DATABRICKS_HOST` and `DATABRICKS_TOKEN`.

By hand, from `internship-UI-main/`:

```bash
npm run build                                   # Vite build + server/dist/bundle.mjs
databricks bundle deploy --profile <profile>
databricks bundle run rr_portal --profile <profile>
databricks bundle run rr_agent  --profile <profile>
```

**CI deploy token expires.** The `DATABRICKS_TOKEN` repository secret is a personal access token created 2026-11-02 with a 31-day lifetime, so **it expires about 2026-12-03** and every deploy fails after that with `Invalid access token (403)` on "databricks bundle deploy". To rotate it: Databricks, User settings, Developer, Access tokens, Generate new token (name it `github-ci-deploy`, leave the scope unrestricted); then GitHub, Settings, Secrets and variables, Actions, update `DATABRICKS_TOKEN` (check Environments, production too), and re-run the failed deploy job. A service principal with OAuth credentials would remove this chore (see `docs/HANDOVER.md`).

Secrets (JWT key, database password, agent database URL) live in the Databricks secret scope `rr-portal` and are wired in by `databricks.yml`. The apps authenticate to Databricks with their own service principals (OAuth M2M); no long-lived token is configured on `rr-agent`.

## 7. Analytics pipeline

Lakebase change feed → `rr_analytics.bronze` → Silver views (latest row per key, emails and passwords dropped) → Gold facts and dimensions → AI/BI dashboards. The SQL is in `analytics/silver.sql` and `analytics/gold.sql`; `analytics/build_dashboard.py` generates the dashboards (edit the generator, never the dashboard in the UI, because a push overwrites it); `analytics/seed.py` creates the demo RRs the dashboards show. Details: [`docs/MEDALLION_DESIGN.md`](internship-UI-main/docs/MEDALLION_DESIGN.md) and [`docs/ANALYTICS_STORAGE_SETUP.md`](internship-UI-main/docs/ANALYTICS_STORAGE_SETUP.md).

## 8. Gotchas that cost time

- **Lakebase endpoint "disabled".** If the API or agent suddenly cannot connect (`The endpoint has been disabled`, SQLSTATE 28000), check the endpoint itself, not the UI badge: `databricks postgres get-endpoint projects/rr-portal-lakebase/branches/production/endpoints/primary` and look at `status.disabled`. Re-enable with update mask `spec.disabled`. It has recurred even with the branch protected.
- **Free Edition auto-stops apps.** A stopped `rr-portal` or `rr-agent` needs `databricks bundle run <app>`.
- **Port clash.** If Vite says "Port 5173 is in use, trying another one", an earlier dev server is still running; stop it rather than starting a second.
- **Dashboards embed.** The embed only works for domains approved in the workspace admin settings; otherwise the page shows an "Open in Databricks" link.
- **Databricks AI/BI editor limits.** Widget expressions must be plain aggregates (`SUM`, `AVG`, `COUNT`); do conditional logic in the dataset SQL.
- **Server tests need a database**, so CI marks the backend job `continue-on-error`.

## 9. Where to go next

Current status, known gaps and a suggested order of work: [`docs/HANDOVER.md`](internship-UI-main/docs/HANDOVER.md). Reading list for a new person: [`docs/README.md`](internship-UI-main/docs/README.md).
