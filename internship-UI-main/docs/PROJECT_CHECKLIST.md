# RR Portal — Done / Left Checklist

Audited 2026-10-15 against code, test runs, and the live Databricks workspace; updated the same day.
`[x]` = verified. `[ ]` = not done. "Unverified" = coded or claimed, not proven at runtime.

## 1. Done and verified

**Platform / deploy**
- [x] Server on Lakebase (pg pool, per-request RLS context); migrations 0001-0003, 0004, 0006-0009 applied
- [x] rr-portal and rr-agent deployed on Databricks Apps (ACTIVE) with Lakebase env/secrets; stale URLs fixed
- [x] Stale workspace `package.json` removed (cause of the install failure); portal SP granted CAN_USE on rr-agent
- [x] Phase 0: rr-agent on OAuth M2M, no static PAT; H-6 checkpoints persist via `DATABASE_URL`
- [x] Live: login, RR data from Lakebase, Generate Summary, Draft with AI, review chat, reload keeps your page

**Workflow built 2026-10-15 (committed once deployed; verified by in-process end-to-end run, see §2)**
- [x] Number ledger: atomic, per-year, never burns on rollback, reserve/release, audit view (admin `/registry/ledger`)
- [x] Use Case registry (step 1a) and ARB registry (step 1b), created before the RR Form and picked on it
- [x] RR Form: Use Case + ARB pickers, team editor (Developer/Lead/PDM), submit gate requires use case (+ ARB for Normal RR)
- [x] RR number (`RR-YYYY-NNN`) from the ledger, no more count-and-check race
- [x] Post-deployment tracking (steps 13-13c): TOPs marks deployed, then pipeline verification -> entity linking -> data dictionary -> validation -> close, each by its owning role; new Deployments page; Data Engineer role gets a sidebar
- [x] Notification read/dismiss is per user (`notification_user_state`), not per role
- [x] User Story / Feature / Task ID format validation (letters, digits, `-` `_` `.`)
- [x] Agent pre-check relabelled (not "approved"), one entry per stage on re-runs
- [x] Creator shown by name, not UUID; agent errors no longer paste HTML into chat; agent proxy no longer cuts streams at 60s
- [x] Demo users have emails (`<username>@rrportal.demo`) so team members link to logins (found by the e2e run)
- [x] RR Document is saved and shown to reviewers (all three types); the canned reviewer text, fake approvals and fake test rows are gone
- [x] File uploads are real (DFD, test screenshots, Infosec approval mail #38, retention approval): stored per RR, viewed by reviewers
- [x] "Automated" fields derived from real data (source owner / approval, parent RR / use case, business approval) or honest manual entries
- [x] Privacy gets a live panel: PII scan, approval mail present, retention rule — and the author sees it as a pre-check
- [x] Minor RR and Bug Fix documents: saved, read-only for reviewers, with flag buttons
- [x] PII masking on save (`shared/pii.ts`, `server/lib/maskDocument.ts`): sample values masked by column classification + value patterns before they reach the database; author sees what was masked; override only with `Not PII: <reason>`; existing data backfilled
- [x] Typed projection `rr_sample_rows` / `rr_dictionary_rows` (migration 0011), rebuilt from the masked JSON on every save
- [x] Reviewers (Privacy, RR Team, TOPs) no longer see an empty RR Document; Save no longer fails on the server-only `masking-report`

## 2. Verification status

- [x] Frontend `tsc` clean, 67 unit tests; rr-agent 24 tests; server unit tests that need no Postgres pass (23)
- [x] Live PII masking run (`e2e-live/masking.mjs`): 14/14 on 2026-10-16, test RR deleted
- [ ] Server `tsc --noEmit` reports config errors only (`.ts` import extensions, `shared/` outside `rootDir`); build is `tsc || true`, so it never fails. Fix the tsconfig
- [x] Ledger concurrency on the live DB: 20 simultaneous allocations -> 20 unique; rollback does not burn a number
- [x] In-process end-to-end run against Lakebase through the real routes as each of 7 roles — 61 checks: numbers, registry, RR form, document + files, derived facts, Minor/Bug Fix documents, 3 approvals, deploy, 5 follow-up steps, notifications (cleans up only what it creates)
- [x] Attachment routes: 17 checks (type/size/magic-byte refusals, replace, reviewer read-only, cascade delete)
- [ ] Not yet verified in the browser: the new pages (Use Case, ARB, Deployments, team editor) after deploy
- [ ] Playwright e2e suite (6 specs) not run

## 3. Still to do before the demo

- [ ] Deploy the latest build (`bundle deploy`, `bundle run rr_portal`, `bundle run rr_agent`) — new code is built and tested locally, not live yet
- [ ] Browser walk-through of the full flow on the live app (steps in the chat)
- [ ] Existing RRs' team emails don't match logins: add `<username>@rrportal.demo` to their teams to give PDMs access

## 4. Analytical dashboard (not built)

Order: deploy, then pipeline spike, then bronze/silver/gold, then dashboard on Gold. In-app `/rrs/stats` is a quicker, separate fix.

- [ ] Ask in-charge: synthetic data OK? real/anonymized RRs? volume, turnaround, rework rate? which metrics (cycle time, risk distribution, rework rate, approver workload, change success)? definition of "risk"?
- [ ] Seed script: ~150-300 RRs over 6-12 months with stage histories, revise loops, uneven workloads (replaces skipped `ensureRRsSeeded`)
- [x] `GET /rrs/stats` (status counts, open work per approval stage, avg cycle time, rework rate, recent approvals; scoped like `GET /rrs`) and `RRManagementPage` wired to it (2026-10-16, checked locally against the live DB for 3 roles; not deployed)
- [ ] Still hard-coded: `SuperAdminPage` (every RR defaulted to Pending), `ReleasePipelinePage` (`DATA` array), `RRTeamManagerPage` (`MEMBERS`)
- [ ] Chart components: status breakdown, cycle time, rework rate, approver workload
- [x] Medallion design written from a read-only analysis of the live DB: `docs/MEDALLION_DESIGN.md` (Gold tables chosen by the insight they carry, not today's row counts)
- [x] Bronze: Lakebase CDF -> `rr_analytics.bronze` (65 tables) on our own S3 bucket, verified with a live insert/update/delete (docs/ANALYTICS_STORAGE_SETUP.md)
- [x] Silver (10 views) and first Gold slice (dim_user, dim_stage, fact_rr, fact_stage_event, fact_stage_status, fact_draft_funnel), matching `/rrs/stats` (analytics/*.sql)
- [x] Mock RR seed in `rr_analytics.bronze_seed` (228 RRs, flagged `is_seed`), merged in Silver; dashboard decisions made (docs/DASHBOARD_PROPOSAL.md)
- [ ] Gold additions (overdue, first-time approval, segment timestamps, defect escape, stale flag, deployment facts), then the AI/BI dashboard on Gold, then in-portal analytics
- [ ] Extend the typed projection to the other document tables (complexity, deployment) and write the mock RR seed (with an `is_seed` flag)
- [ ] Admin Overview (`SuperAdminPage`): replace its wrong numbers (27 total/active incl. 19 drafts, "Privacy: 27 pending") with `/rrs/stats`; check what "Approve all" touches
- [ ] Tvishaa's Visual Analytics design (Figma only) — decide how much to build

## 5. Security and hygiene

- [ ] C-5: `CREDENTIALS` exported from `LoginScreen.tsx` (demo passwords in the client bundle)
- [ ] H-1: `middleware/auth.ts` warns instead of failing on a missing/short `JWT_SECRET`
- [ ] M-2: login rate limit relaxed to 10,000 when `E2E=1` (`routes/auth.ts`)
- [ ] H-5: agent `_threads` / `_rate_buckets` are process-local
- [ ] `uc.py` still queries the SQL Statements API (and the old Delta tables, not Lakebase)
- [ ] `DISABLE_TRACING=1`; polling (2/5/10/30s) instead of push
- [ ] Server DB tests need a Postgres (3 of 4 suites fail locally); CI jobs are `continue-on-error`, no Postgres service, no migration step
- [ ] Remove Vercel files and dual-hosting claims in docs; update `CLAUDE.md`

## 6. Roadmap (target architecture)

- [ ] Vector Search index + sync job + search agent; AI Gateway; tracing/eval
- [ ] Lakeflow jobs, medallion pipeline, Unity Catalog policies, governed functions, Genie
- [ ] Unity Catalog PII mask (PII plan phase 6) is **deferred**: nothing reads the typed tables through Unity Catalog and values are masked on save. Catalog `rr_lakebase` exists (no schemas). Revisit if the tables are exposed via a Databricks tool
- [ ] DataKatalogam sync for use case / ARB numbers (`id_ledger.external_ref` is ready for it)
- [ ] Azure DevOps lookup for User Story / Feature / Task IDs (format-only today)

## 7. Blocked by Free Edition

- Databricks SSO and per-user identity forwarding (Phases 2/3)
