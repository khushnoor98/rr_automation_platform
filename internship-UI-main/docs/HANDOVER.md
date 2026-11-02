# Handover: state of the project and what to do next

Written 2026-11-02 at the end of the internship. Read the root `README.md` first for setup.

## Current state

- Branch `revision-loop` holds everything; it is the most recent work and should be merged into `main`. CI deploys only from `main`, so until the merge the live apps are whatever was last deployed from a laptop (2026-10-30, `databricks bundle deploy`).
- Both Databricks Apps (`rr-portal`, `rr-agent`) and the Lakebase database were working on 2026-10-30. Free Edition stops apps and may disable the Lakebase endpoint after idle time (see README, "Gotchas").
- Tests: 113 frontend, 34 agent (offline), server integration suites need a live database. The 2026-10-30 session did not run a smoke test on the deployed site.

## Known gaps (verify before relying on any of them)

| Area | What is missing or unverified |
|---|---|
| **My Approvals page** | It reads `owned_databases`, `source_access_requests`, `impact_notifications`, `arb_meetings`, but nothing writes those tables, so every user sees zeros. Real approval activity lives in `approval_requests` and the ARB registry. The agreed design is to derive the page from those; not built. |
| **Shared "Submit for Review" footer** | `RRPageShell` renders it on four pages. In reviewer mode it is a legitimate step; in the developer's own view it only flips local state and shows a canned message. Decide per page: relabel, wire, or remove. |
| **Approval chains** | The chain RR Team, Privacy, TOPs is fixed (`DEFAULT_STAGES` in `server/routes/rrs.ts`). Reusable approval groups and an RR-manager "fast track" were discussed and parked until it is confirmed that chains really differ. Analytics assume three stages. |
| **Agent thread state** | LangGraph checkpoints are durable (Lakebase), but the thread-ownership map and rate-limit buckets in `rr-agent/app.py` are in process memory. Restarting loses them. |
| **Dashboards in the portal** | Embedding worked on localhost; the deployed embed and the manager dashboard embed were not verified. The approved-domains list in workspace admin settings must include the portal domain. |
| **Phase 0 (OAuth M2M for the agent)** | `rr-agent` has no static token in `app.yaml`. Its service principal needs *Can Query* on the model endpoint and *Can Use* on the SQL warehouse; confirm these grants and that "Draft with AI" returns a real (non-mock) answer after deploy. |
| **Migrations in production** | `db/migrations` 0001 to 0011 exist; whether all are applied to the production Lakebase was never confirmed. CI has no migration step. |
| **Vector Search** | The write side exists (AI summaries are queued in `rr_index_content` after creator sign-off). No index, sync job or search agent is provisioned. |
| **Per-user identity and SSO** | Blocked on a Free Edition workspace. Needs a paid workspace; do not plan it as ordinary engineering work. See `docs/AI_PLATFORM_MIGRATION.md`. |
| **Draft UX** | An open AI draft loses its screen state when toggling Chat and Side by side. Concurrent edits to one field: last Apply wins. |
| **Demo data** | The dashboards show generated demo RRs (`is_seed`), not real ones. To show real RRs, remove the `f.is_seed` filters in `analytics/build_dashboard.py`. About 20 empty "Untitled RR" drafts may remain from testing; delete them with "Delete RR". |
| **CI deploy token** | `DATABRICKS_TOKEN` (GitHub Actions secret) is a personal access token that **expires about 2026-12-03**; deploys then fail with 403. Rotation steps are in the root README, "Deploy". Longer term, replace it with a service principal using OAuth M2M so there is no expiring personal credential. |
| **Hygiene** | Three default dashboard/warehouse ids and the workspace host are hard-coded for the original workspace (`app.yml`, `databricks.yml`, `analytics/dbsql.py`, `server/routes/analytics.ts`). Change them if you move workspaces. Demo credentials are shown on the login screen. |

## Suggested order of work

1. Merge `revision-loop` into `main`, let CI deploy, and smoke-test as developer, rr-team and rr-manager.
2. Confirm migrations and service-principal grants in production (table above).
3. Wire My Approvals to real data, and fix the shared footer button.
4. Keep AI draft state across the Chat / Side by side toggle, then add RR Document drafting.
5. Restrict RR chat to the creator, members, reviewers, manager and admin.
6. Revisit approval groups once the in-charge confirms whether chains vary.

## Documents worth reading, in order

1. `docs/ARCHITECTURE_DIAGRAM.md` and `docs/DATABRICKS_ARCHITECTURE.md`: what runs where.
2. `docs/RR_PROCESS_MAP.md`: the business process the app models.
3. `docs/LAKEBASE_SCHEMA.md`: the database design.
4. `docs/SOLUTIONS_DESIGN.md`: the full solution description.
5. `docs/LEARNINGS.md`: what was learned, including agentic AI and Databricks.
6. `docs/archive/`: finished plans, audits and session notes. Historical; some claims in them are out of date (for example dual hosting on Vercel, which was removed).
