# Session log — RR Portal finish-up, 2026-10-15

Last updated at the point the PII-masking design was proposed (not yet built).
Commits this session: `e597742` → `3ddee05` → `c162431` → `c02c1cf` → `54f8779` → `1279cd9` → `95307a8` → `d3e227b`.

---

## 1. Files / Code Modified

### Config and deploy
- `app.yml` — Lakebase host/port/db/user env, `LAKEBASE_PASSWORD` from secret; corrected `AGENT_APP_URL`
- `databricks.yml` — declared secrets `lakebase-password` (portal) and `agent-database-url` (agent)
- `rr-agent/app.yaml` — `DATABASE_URL` from secret; `ALLOWED_ORIGINS` now only the real portal host
- Workspace (not in git): secrets `lakebase-password`, `agent-database-url` in scope `rr-portal`; portal service principal granted `CAN_USE` on rr-agent; stale workspace `package.json` files deleted (cause of the install failure)

### Database migrations (`db/migrations/`) — all applied to live Lakebase as the app role
- `0004_use_case_arb_registry.sql` — `use_cases`, `arbs`
- `0006_number_ledger.sql` — `id_counters`, `id_ledger`, `notification_user_state`; dropped the per-type sequences
- `0007_backfill_rr_numbers.sql` — seeded the ledger from existing `RR-2026-001…006`
- `0008_rr_use_case_link.sql` — `rr_use_case_link` (replaced an `ALTER TABLE rrs` the app role can't run; `0005` was added then removed, never applied)
- `0009_demo_user_emails.sql` — `<username>@rrportal.demo` emails so RR team members link to logins
- `0010_attachment_blobs.sql` — `rr_attachment_blobs` (bytea)

### Server (`server/`)
- `app.ts` — mounts registry / deployments / attachments / document-context routes; global `onError` (logs detail, generic client message)
- `db/client.ts` — query params accept `Buffer`; seeds create demo users with emails
- `db/ids.ts` (new) — number allocator (`allocateNumber`, `claimReserved`, `markUsed`, reservation expiry)
- `routes/registry.ts` (new) — reserve / release numbers, use cases, ARBs, admin ledger view
- `routes/deployments.ts` (new) — TOPs marks deployed, then 5 follow-up stages by owning role (process steps 13–13c)
- `routes/attachments.ts` (new) — upload / list / download / delete (8 MB, allow-listed types, magic-byte check, one file per field)
- `routes/documentContext.ts` (new) — derived facts: source tables + owners + status, impact/business approvals, parent RR, use case, ARB
- `routes/notifications.ts` — read / dismissed state per user
- `routes/rrs.ts` — `form_data` read/save (`rr_document_sections`, one statement, validated before any change), use-case link, ARB/story-ID validation, submit gate (use case + ARB), RR number from ledger, creator names, `canModifyRR` exported
- `routes/agents.ts` — proxy timeout no longer cuts streaming responses

### Agent (`rr-agent/`)
- `graph.py` — approval pre-check states `looks_ok` / `flagged` (never "approved"); one entry per stage on re-runs
- `tests/test_contracts.py` — updated for the above

### Frontend (`src/`)
- New pages/components: `DeploymentsPage`, `shared/TeamMembersEditor`, `shared/AttachmentField`, `shared/DerivedField`, `shared/PrivacyChecklist`, `shared/docForm` (hook + bound inputs + `SaveButton` + `NoRRBanner`), `shared/tableData`
- New hooks/lib: `useRegistry`, `useDeployments`, `useAttachments`, `useDocumentContext`, `lib/piiScan`
- Rewritten: `MinorRRPage`, `BugFixRRPage` (fabricated approvals removed; saved; read-only for reviewers; flag buttons)
- Changed: `UseCaseNumberPage`, `ARBNumberPage`, `RRFormPage` (use case / ARB pickers, team editor), `RRDocumentPage`, `RRDocumentFullPage`, `RRDashboardPage` (reports auto-selected RR), `App.tsx` (restores page on refresh, drops a stale RR, Deployments route, Data Engineer landing), `sidebarConfig`, `IconNavigation`, `types`, `breadcrumbConfig`, `FormPrimitives` (`EditableTable` controlled mode; dead `UploadZone` / `ScreenshotCard` / `AutomatedField` removed), `useAgentStream`, `RevisionTypes`, `FormAssistantView` / `ValidationAssistantView` / `rrAgentClient` (agent errors no longer paste HTML), creator-name display sites
- Tests: `sidebarConfig.test.ts` updated; `tableData.test.ts` (7), `piiScan.test.ts` (12) added

### Docs
- `docs/PROJECT_CHECKLIST.md`, `docs/PLAN_DOCUMENT_COMPLETION.md`, this file

---

## 2. Key Decisions Made

- **Numbers:** the portal is the registry. A ledger + per-year counter allocates `UC-` / `ARB-` / `RR-` numbers atomically; users can reserve and release; voided numbers are never reused. DataKatalogam sync is roadmap (`id_ledger.external_ref` is ready).
- **Process order:** Use Case → ARB (Normal RR only) are created before the RR Form and picked on it. Normal RR needs both; Minor / Bug Fix need a parent use case.
- **RR → use case link** lives in a link table (app role can't alter `rrs`); real foreign key to the registry.
- **Document storage:** one text value per field key in `rr_document_sections` (tables as JSON). Typed tables deferred.
- **Files:** stored in Lakebase as `bytea`, 8 MB cap; a Unity Catalog Volume is the later home.
- **"Automated" fields:** derive from real data where it exists; otherwise honest manual entries (Connectivity, business end users, Ranger). Nothing is displayed as "approved" unless it is.
- **Demo users get emails** so team-member matching works. PDM visibility depends on being listed in the RR's team.
- **Tests:** live end-to-end run through the real routes (61 checks) + attachment run (17) + unit tests (48). Test scripts delete only what they create and run direct SQL as the admin role (row-level security hides drafts otherwise).
- **PII masking:** Unity Catalog masking was tested and **does** work on a registered Lakebase catalog via a governed tag + ABAC policy, but only for reads through Unity Catalog — not the portal's own Postgres reads, and not the stored raw value. Direct `SET MASK` / row filter on a registered Lakebase table is refused (read-only).
- **Agreed direction (proposed, awaiting go-ahead):** mask by column classification (PII Flag + PII-looking name, value patterns as backstop) on the server at save time, format-preserving, shown to the author; then typed storage; then the Unity Catalog policy on the same tags.

---

## 3. Objectives — Done vs Pending

### Done and verified
- [x] Lakebase port deployed; portal + agent running on Databricks Apps; login, summaries, Draft with AI, review chat
- [x] Number ledger (concurrency, rollback, reserve / release verified on the live DB)
- [x] Use Case + ARB registry and RR Form pickers; submit gate
- [x] Team editor on the RR Form
- [x] Post-deployment tracking (5 stages, owning roles, audit trail) + Deployments page + Data Engineer role
- [x] Per-user notification state
- [x] Agent "approved" wording fixed; stage de-duplication
- [x] RR Document saved and shown to reviewers (Normal, Minor, Bug Fix)
- [x] Real file uploads (DFD, screenshots, Infosec approval mail #38, retention approval)
- [x] Derived document facts; PII scan + Privacy checklist panel
- [x] Fixes found while testing: no-RR-selected trap, Save feedback, tab-to-tab field leakage, creator UUIDs, proxy stream cut, HTML in chat, reload keeps page
- [x] Unity Catalog masking spike run; every spike object removed from the workspace

### Pending
- [ ] **Browser walk-through of the full flow on the live app** (Privacy review screen not yet confirmed visually)
- [ ] **PII masking on save** (classification-driven) — designed, not built
- [ ] Typed storage for sample data / data dictionary; Unity Catalog tag + ABAC policy; `rr_visible()` schema-qualification (owner-only change)
- [ ] **Analytical dashboard** — nothing built; four pages still show fake numbers (RRManagement, SuperAdmin, ReleasePipeline, RRTeamManager); needs `/rrs/stats`, charts, and sample data (ask in-charge)
- [ ] Privacy's turn currently opens when RR Team approves, before the document exists (needs a "document submitted" gate)
- [ ] Security / hygiene: C-5 demo credentials in the client bundle, H-1 weak JWT secret only warns, M-2 relaxed rate limit under `E2E=1`, H-5 agent state in process memory, Vercel leftovers, `CLAUDE.md` stale
- [ ] CI: server DB tests need Postgres; jobs `continue-on-error`; no migration step
- [ ] Roadmap: medallion pipeline, Vector Search, Genie, Lakeflow jobs, DataKatalogam / Azure DevOps integrations, SSO (blocked on Free Edition)

---

## 4. Next Step

Waiting on go-ahead to build **classification-driven PII masking on save** (about 1 hour):
1. Server: mask sample values for PII-flagged / PII-looking columns and pattern matches, format-preserving, before they reach the database; return what was masked.
2. UI: tell the author which values were masked; require a stated reason to un-flag a PII-looking column.
3. Unit tests for the masker; extend the live end-to-end run; deploy once.

After that: typed storage + Unity Catalog policy, then the browser walk-through, then the analytical dashboard.


## 2026-10-15 — PII masking, phases 1–4 (built, verified, not yet committed or deployed)

- **Decisions:** author may un-flag a PII-looking column (PII Flag = No **with** a Description; value patterns still mask) · free text left to the scan · UC exemption = admins only · permanent UC objects **not approved yet** (phase 6 on hold).
- **New:** `shared/pii.ts` (one classifier + masker for browser and server), `server/lib/maskDocument.ts`, `server/scripts/mask-existing.ts` (backfill), `e2e-live/masking.mjs` (live run), tests `src/tests/pii.test.ts` (+16) and `server/test/maskDocument.test.ts` (+5).
- **Changed:** `PATCH /rrs/:id` masks sample tables before the write and returns `masking_report`; `masking-report` is a server-only key (client write -> 400). `docForm.tsx`, `RRDocumentFullPage.tsx`: after Save the masked values replace the page's tables and a notice lists what was masked. `PrivacyChecklist`: "Masked on save" row. `piiScan.ts`: reuses the shared module, wording now "masked when you save", honours the override.
- **Verified:** unit tests 63 frontend + 5 server pass, `tsc` clean; live run 14/14 (mask, report, stored value masked, original nowhere in stored document, re-save no-op, dictionary-only save, stored-dictionary classification, override, malformed JSON, report key rejected; test RR deleted). Backfill dry-run -> apply -> dry-run: 1 RR, 3 values masked (RR-2026-008), then 0 left.
- **Not done:** phase 5 typed tables, phase 6 Unity Catalog (needs approval), phase 7 deploy + browser walk-through. Raw values written earlier remain in Lakebase point-in-time history until the restore window passes.

### Phase 5 — typed projection (built, applied to live Lakebase, verified; not yet deployed)
- Migration `0011_pii_projection.sql` applied as the app role: `rr_sample_rows` (with `is_pii`, `pii_reason`) and `rr_dictionary_rows`, cascade-deleted with the RR; no RLS (nothing reads them through the portal; Unity Catalog can't evaluate `rr_visible()`).
- `server/lib/projectSamples.ts` rebuilds both tables from the stored (already masked) JSON after any save touching a sample/dictionary table, so a dictionary-only save re-labels existing sample rows. Backfill ran: 1 RR, 3 sample + 3 dictionary rows.
- Scripts: `server/scripts/apply-migration.ts`, `project-existing.ts`, `check-projection.ts` (live, 9/9). Server unit tests 7. Masking live run still 14/14.
- Browser walk-through NOT done: the Chrome extension was not connected. Needs doing by hand or once the extension is connected.

### Walk-through fixes, stricter override, deploy (2026-10-15)
- **Reviewer saw an empty RR Document:** the reviewer dashboard never reported its selected RR (`onSelectRR` missing in `App.tsx`), so Privacy / RR Team / TOPs got no RR. Fixed; reviewers also see the "No RR is selected" banner. Confirmed by the user on the local app: Privacy now sees the sample values.
- **Save failed with "masking-report is written by the server":** pages round-tripped the server-only key. `useUpdateRR` now strips it (`withoutServerKeys`, 2 tests). Missed earlier because the live script did not replay a loaded document.
- **Override rule tightened:** any non-empty description had un-flagged a column (dictionary row `mobile_no`, flag "no", description "Phone" -> value stayed raw). Now PII Flag = No **and** Description starting `Not PII: <reason>`. Tests added; stored `mobile_no` value masked by re-running the backfill (1 value) and the typed tables re-projected.
- **Deployed** (`bundle deploy` + `bundle run rr_portal`) twice; the app had been STOPPED by the workspace ("stopped due to workspace or account status") and was restarted with `databricks apps start`. App reports RUNNING. Frontend 67 tests, server 7, `tsc` clean, live masking run all pass.
- **Phase 6 (Unity Catalog) approved by the user but NOT done:** the first step (`databricks postgres create-catalog rr_lakebase --json '{"spec":{"branch":"projects/rr-portal-lakebase/branches/production","postgres_database":"databricks_postgres","create_database_if_missing":false}}'`) was blocked by the auto-mode classifier ("Modify Shared Resources"). Needs a Bash permission rule, or the user to run it. Then: governed tag `rr_pii`, tag `sample_value_1..3` on `rr_sample_rows`, mask function + policy exempting admins, verify.

## 2026-10-16 — handover: where Unity Catalog (phase 6) stands and what to do next

**State**
- Catalog `rr_lakebase` exists and is ACTIVE (`MANAGED_ONLINE_CATALOG`, branch `projects/rr-portal-lakebase/branches/production`, database `databricks_postgres`, owner shravanidhus1@gmail.com). `create-catalog` now answers "already exists". Request body is in `db/uc/catalog.json` (PowerShell mangles inline JSON; use `--json "@<full path>"`).
- Unity Catalog shows **no schemas** in it yet. UC connects as the Postgres role `shravanidhus1@gmail.com`; `rr_portal`, `rr_sample_rows` and `rr_dictionary_rows` belong to the app role `rr_portal_app`, so that role cannot see them.
- Everything else (masking, typed tables, reviewer fix, Save fix, strict override, deploy) is done, committed and live. Last commit `f2bd302`. Nothing pushed to a remote.

**To do, in order** (the auto-mode classifier blocked steps 1 and 3; each needs a Bash permission rule or for you to run it)
1. **Grant read access to the UC role** (blocked as "Permission Grant"): from `server/`, run `node --experimental-strip-types --env-file=../.env scripts/grant-uc-reader.ts "shravanidhus1@gmail.com"`. Gives USAGE on `rr_portal` and SELECT on only `rr_sample_rows`, `rr_dictionary_rows`.
2. Check: `databricks tables list rr_lakebase rr_portal` should show the two tables (if still empty, wait a few minutes and retry; the catalog may need to sync).
3. **Governed tag `rr_pii`** (tag policy), then tag `sample_value_1`, `sample_value_2`, `sample_value_3` on `rr_sample_rows` (the spike found this works through UC).
4. **Mask function** in a governance schema, and an **ABAC column-mask policy** on the tag for all account users, **exempting admins only** (the user's decision). Direct `SET MASK` on a registered Lakebase table is refused; use the tag + policy route.
5. **Verify:** a non-admin principal reads masked values; an admin reads the stored (already portal-masked) values. Delete nothing else; clean up only objects created.
6. Document in `PLAN_PII_MASKING.md` what it covers (reads through Unity Catalog only; the portal's own reads rely on the server-side masking) and tick phase 6.
7. Then phase 7 leftovers: update `PROJECT_CHECKLIST.md`, and finish the browser walk-through (the author path and Privacy path were checked by the user on local; re-check on the live URL after the last deploy).

**Reminders**
- The app's compute was STOPPED by the workspace once today ("stopped due to workspace or account status"); if the live URL says "App Not Available", run `databricks apps start rr-portal` then `databricks bundle run rr_portal`.
- Local servers (backend 3001, Vite 5173) may still be running from this session.
- Remaining pending items from the earlier list: analytical dashboard, Privacy's turn opening before the document exists, security/CI items, roadmap.


## 2026-10-16 (later) — phase 6 deferred, phase 7 checks

- **Phase 6 (Unity Catalog mask) deferred**, plan and checklist updated (commit `e13e20e`). Reason: `rr_sample_rows` / `rr_dictionary_rows` are read by nothing through Unity Catalog (the portal reads the JSON in `rr_document_sections`), values are already masked on save, and the analytical dashboard uses RR statistics, not sample values. The grant script was blocked twice by the classifier and was never run; catalog `rr_lakebase` stays (ACTIVE, no schemas). Resume steps are in `PLAN_PII_MASKING.md` Phase 6.
- **Table review:** only `sample_value_1..3` on `rr_sample_rows` would ever need a Unity Catalog mask. Names, emails of team members, audit trail, technical structure and dictionary metadata must stay readable. `users.password` is a hash and is not exposed. Legacy `rr_sample_data_rows` / `rr_table_sample_rows` (from `0001_lakebase_schema.sql`) have 0 rows and no readers or writers.
- **Checks:** frontend `tsc` clean, 67 tests pass; server 23 unit tests pass (3 files need a Postgres on localhost); live masking run 14/14, test RR deleted. Server `tsc --noEmit` shows config errors only (`.ts` import extensions, `shared/` outside `rootDir`).
- **App was STOPPED again by the workspace**; restarted with `databricks apps start rr-portal`. State RUNNING, deployment SUCCEEDED, URL answers 302 (sign-in redirect).
- **Left:** browser walk-through on the live URL (needs a sign-in), server tsconfig fix, then the analytical dashboard.

## 2026-10-16 (evening) — Bronze/Silver/Gold built, dashboard proposal written (awaiting review)

**Done and verified**
- **RR Management page** now reads `GET /rrs/stats` (commit `b403bf7`; not deployed). It is not linked from any sidebar. The decision since: put the stats on the Super Admin page instead (its numbers are wrong: 27 total/active incl. 19 drafts, "Privacy: 27 pending"; check what "Approve all" touches before anyone uses it).
- **Phase 6 (Unity Catalog PII mask) deferred**: nothing reads the typed tables through Unity Catalog, values are masked on save. Revisit only if those tables are exposed through a Databricks tool.
- **Lakebase CDF works.** First refused (default storage). Free Edition allows storage credentials, external locations and catalogs on them, so we added our own S3 bucket and started the feed. Setup, names, cost and undo steps: `docs/ANALYTICS_STORAGE_SETUP.md`.
  - AWS: second, standard account (the first, Builder-ID sign-up, fixed the region to Sydney). Bucket `rr-portal-uc-sd-3110` (us-east-2), policy `rr-portal-uc-access`, role `rr-portal-uc-role`. Paid plan (no credits; phone/card matched a closed account). **Check the $5 budget alert and root MFA exist.**
  - Databricks: credential `rr_portal_uc_cred`, external location `rr_portal_uc_loc`, catalog `rr_analytics`, schema `rr_analytics.bronze` (65 `lb_*_history` tables). Nothing is granted to anyone but the owner. Bronze holds `lb_users_history` (password hash) and `lb_rr_attachment_blobs_history`; Silver/Gold never read them.
  - `REPLICA IDENTITY FULL` set on all 65 tables (`server/scripts/set-replica-identity.ts`, `replica-identity-owner.sql`; 56 tables are owned by the login, 9 by the app role).
  - Test: a test RR's insert, 7 updates and delete appeared in `lb_rrs_history` within seconds. Starting the feed restarted the database compute once.
- **Silver** (10 views, `analytics/silver.sql`) and first **Gold** slice (`dim_user`, `dim_stage`, `fact_rr`, `fact_stage_event`, `fact_stage_status`, `fact_draft_funnel`, `analytics/gold.sql`). Views, not tables, on purpose. Verified equal to `/rrs/stats` (8 in progress, 4 waiting on RR Team, 4 on Privacy, 0 rework). UUIDs are BINARY in Bronze and converted in Silver.
- **Dashboard proposal** (`docs/DASHBOARD_PROPOSAL.md`, commit `c3259fe`): all 65 tables classified (8 Core, 5 Context, 36 Next, 16 No), KPI definitions, filters, page layout, role visibility, mock-data plan, seven open decisions for the in-charge.

**Waiting on the user**
- Review of the proposal. Then: build the mock-data generator (plan: separate schema `rr_analytics.bronze_seed`, `is_seed` flag, about 250 RRs over 12 months, fixed random seed; no write to the live app). The in-charge has not yet answered whether synthetic data is acceptable.

**State left behind**
- The deployed portal app is STOPPED by the workspace (`databricks apps start rr-portal`). The latest portal changes (`/rrs/stats`, masking fixes) are committed but the last deploy predates `/rrs/stats`.
- No local servers are running. Nothing is pushed to a remote.
- Helpers used for Databricks SQL live in the session scratchpad only (`dbsql.py`, `run_file.py`); the SQL itself is in `analytics/`.

**Still open**
- Super Admin page rewiring to real stats; manager and gate-team scoped views; the remaining Gold facts; the AI/BI dashboard on Gold; server tsconfig errors; security items (C-5, H-1, M-2) and CI items in `PROJECT_CHECKLIST.md`.

## 2026-10-16 (night) — dashboard decisions made, mock data generated

- **All seven dashboard decisions made** and logged in `docs/DASHBOARD_PROPOSAL.md` section 8 (synthetic first; approval time in segments; overdue = past ETA, stage targets off until supplied; first-time approval rate, final reject state is an open process question; defect-escape proxy, deployment outcome field is an open process question; tiered visibility; AI/BI dashboard first then in-portal analytics). Build order in section 9; trimmed questions for the in-charge in section 10.
- **Mock data built and verified** (`analytics/seed.py`, schema `rr_analytics.bronze_seed`): 228 submitted RRs + 80 drafts over 12 months, 29 demo users, full stage and deployment history, a Privacy backlog in June, defect-escape bug fixes. Silver now merges it with an `is_seed` flag (13 views, `analytics/build_silver.py`), Gold carries `is_seed`. Real data is unchanged when demo rows are excluded. No application code reads `rr_analytics`. Remove with `DROP SCHEMA rr_analytics.bronze_seed CASCADE`.
- **Corrections found while building:** the code gives every RR type the same three stages (the Minor and regularised variants in the docs are not implemented); the proposal's assumed state mix was inconsistent with its own durations and was updated to what the model produces.
- **Next:** Gold additions (ETA/overdue, first-time approval, segment timestamps, defect escape, stale flag, deployment facts), then the AI/BI dashboard on Gold. The portal app is still stopped by the workspace.

## 2026-10-17 — Gold additions built, AI/BI dashboard started

**Done and verified**
- **Gold additions** (`analytics/gold.sql`, commit `c565270`), all deployed to `rr_analytics.gold`:
  - `fact_rr` gained `is_overdue` / `days_overdue` (past ETA and not live), `is_stale` (unfinished, no activity for 30 days, assumption), segment timestamps `approved_at` / `went_live_at` / `closed_at` and durations `approval_days`, `deployment_wait_days`, `post_deploy_days`, `end_to_end_days`, `days_live`, `total_send_backs`, `is_clean_pass`, `has_later_bugfix`, `days_to_first_bugfix`, and `as_of` (real now for real rows, frozen 2026-10-16 12:00 for demo rows). `cycle_days` and `completed_at` are kept (they end at the last stage event).
  - New `fact_stage_round` (per RR per stage: send-backs, first-time approval, rounds to approval, hours to approval, currently sent back) and `fact_deployment_event` (per RR per follow-up step).
  - `dim_stage` gained `target_hours` (48 for every stage) with `target_is_demo = true`; `fact_stage_status` gained `hours_waiting` and `is_beyond_target`.
- **Checks matched the generator:** 201 completed / 20 in progress / 7 sent back; 56 RRs with a send-back; first-time approval 89% RR Team, 91% Privacy, 96% TOPs; 189 RRs deployed; real data still 8 RRs, all in progress; defect escape 12.6% of completed non-Bug-Fix RRs, median 25 days to the bug fix.
- **Bug fixed:** the portal leaves `updated_at` empty on the first stage, so waiting time was blank for real RRs. `hours_waiting` now falls back to the submission time.

**Findings**
- Real data: 4 of 8 RRs are past ETA and every waiting stage has waited 600+ hours (test data left idle, not a defect).
- Per-RR clean pass is 78% (156 of 201); the 89/91/96% figures are per stage. Label the dashboard tile "Clean pass rate (RR)".
- Demo step durations in calendar days are about a third of the documented medians because the seed turns 1 business day into about 8 working hours. Not changed.
- `approval_days` and `cycle_days` average the same on demo data (10.1 days); both are kept.

**Dashboard (Databricks AI/BI, built by the user in the UI)**
- Dashboard "RR Analytics" created on the serverless warehouse with four datasets: `ds_rr` (`fact_rr`), `ds_waiting` (waiting stages joined to RR filter fields), `ds_trend` (monthly median and p90 approval days), `ds_funnel` (`fact_draft_funnel`). All queries ran.
- Currently adding the five KPI counters on page 1 (Total RRs, Awaiting approval, Overdue, Avg approval time, Clean pass rate). In this UI the dataset is chosen through the field picker (+ next to Value), after switching the visualization type to Counter.

**Plan for the dashboard (from `docs/DASHBOARD_PROPOSAL.md`)**
1. **Overview:** the five tiles; RRs per month by type; median and p90 approval-time trend; draft funnel; filters (date, release type, demo data, vertical, platform); a "Demo data" banner.
2. **Teams and queues:** waiting per team and oldest wait, stage turnaround, approver workload, throughput per week.
3. **Quality:** rework rate trend, send-backs by stage, ETA slippage with reasons, defect escape (proxy).
4. **After deployment:** time to close, duration per follow-up step, planned vs actual deployment, stacked end-to-end bar.
5. **RR detail** drill-through. Then publish, check each tile against the numbers above.
- After the admin dashboard: in-portal analytics for manager/admin, then gate teams and developers, with role scoping enforced by the server (Unity Catalog cannot separate portal roles on Free Edition). Super Admin page still to be rewired to real stats.

**Still open**
- Six questions for the in-charge (label of approval time, ETA meaning, real stage durations and targets, final rejected state, deployment outcome, real anonymised sample).
- The portal app is still stopped by the workspace. Nothing pushed to a remote.
