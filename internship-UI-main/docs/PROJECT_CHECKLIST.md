# RR Portal — Done / Left Checklist

Audited 2026-10-15 against code, test runs, and the live Databricks workspace.
`[x]` = verified. `[ ]` = not done. "Unverified" = coded or claimed, not proven at runtime.

## 1. Verified done

- [x] Frontend typechecks (`tsc --noEmit` exit 0)
- [x] Frontend unit tests: 29 pass
- [x] rr-agent tests: 24 pass
- [x] Server ported to Lakebase (pg pool, per-request RLS context, migrations 0001-0003)
- [x] Auth fixes C-1..C-4, H-7 present in code (no `/debug`, no `Math.random` IDs) — unverified at runtime
- [x] Phase 0: rr-agent uses OAuth M2M, no static PAT (rr-agent deploy 2026-10-14 SUCCEEDED)
- [x] H-6: LangGraph checkpoints persist in Postgres via `DATABASE_URL` (verified locally)
- [x] AI summary + creator sign-off gate (backend routes + `RRSummaryPanel` / `useSummary`)
- [x] Lakebase project `rr-portal-lakebase` exists
- [x] Model Serving endpoint (llama-3.3-70b) in use by the agent

## 1b. Done 2026-10-15 (deploy day)

- [x] Lakebase env/secrets added; stale URLs fixed; rebuilt and committed (e597742)
- [x] Stale workspace package.json files removed; rr-portal and rr-agent deployed, both ACTIVE
- [x] Login works on the live portal; live RR data loads from Lakebase
- [x] Portal service principal granted CAN_USE on rr-agent (was missing after redeploy)
- [x] Generate Summary works end-to-end on the live app (201, ~8s)
- [ ] Still to smoke-test: Draft with AI, summary approve -> rr_index_content row, approvals/chat

## 2. Blocking the ship (do first)

- [ ] Diagnose rr-portal "Error installing packages" (last 3 deploys FAILED; last success 2026-09-23). Read `/logz`
- [ ] Start both apps (both STOPPED — Free Edition auto-stop)
- [ ] Rebuild `dist/` and `server/dist/bundle.mjs` (both dated 2026-09-23; bundle has no Lakebase code)
- [ ] Add `LAKEBASE_HOST/PORT/DATABASE/USER/PASSWORD` to `app.yml` + secrets scope (server throws at boot without them)
- [ ] Fix stale `AGENT_APP_URL` in `app.yml` and `ALLOWED_ORIGINS` in `rr-agent/app.yaml` (real host ends `...7474649871900080`)
- [ ] Re-check app service-principal grants (portal -> agent `CAN_USE`; agent -> model/warehouse)
- [ ] Add `DATABASE_URL` to rr-agent deploy (it falls back to in-memory checkpoints)
- [ ] Apply migrations 0001-0003 to live Lakebase and confirm tables/RLS (unverified)
- [ ] Re-enable seed data (`ensureRRsSeeded`, `ensureMyApprovalsSeeded` are skipped)
- [ ] Commit the ~40 modified + new files (Lakebase port, summary UI, docs)
- [ ] Deploy, then smoke-test login + one RR end to end

## 3. Analytical dashboard (not built)

Order: deploy first, then pipeline spike, then bronze/silver/gold, then dashboard on Gold.
In-app `/rrs/stats` is a separate, quicker fix (reads Lakebase).

- [ ] **Sample data (when we reach this stage):** ask in-charge — synthetic data OK? real/anonymized RRs allowed? expected volume, turnaround, rework rate? which metrics matter (cycle time, risk distribution, rework rate, approver workload, change success)? any official definition of "risk" / "change success"?
- [ ] Check schema stores a timestamp per stage transition, and whether "risk" is stored or derived (check `RR_PROCESS_MAP.md`)
- [ ] Write seed script for new Lakebase schema: ~150-300 RRs over 6-12 months, mixed types, stage histories, revise loops, uneven workloads, some rejections/emergencies (replaces skipped `ensureRRsSeeded`)
- [ ] Pipeline spike: confirm Free Edition route from Lakebase to Delta (CDC / UC catalog over Lakebase / scheduled copy job)
- [ ] Bronze/silver/gold for RRs, stages, approvals, chat; silver types `form_data` / `flags`
- [ ] AI/BI dashboard on Gold
- [ ] `GET /rrs/stats` endpoint (SQL aggregates: status counts, cycle time, approver workload)
- [ ] `RRManagementPage`: replace hard-coded numbers (124/18/31/67/8) and workloads
- [ ] `SuperAdminPage`: stop defaulting every RR to Pending/Awaiting/Not Started; use real stage data
- [ ] `ReleasePipelinePage`: compute stats and workflow bar from server data, not the `DATA` array
- [ ] `RRTeamManagerPage`: replace hard-coded `MEMBERS` workload list
- [ ] Add chart component(s): status breakdown, approval cycle time, rework rate, approver workload
- [ ] Tvishaa's Visual Analytics design (Figma only) — decide how much to implement
- [ ] Optional / roadmap: AI/BI dashboards + Genie on a Gold layer

## 4. Security and hygiene

- [ ] C-5: `CREDENTIALS` still exported from `LoginScreen.tsx`
- [ ] H-1: `middleware/auth.ts` warns instead of failing on missing/short `JWT_SECRET`
- [ ] M-2: login rate limit relaxed to 10,000 when `E2E=1` (`routes/auth.ts`)
- [ ] H-5: `_threads` / `_rate_buckets` in `rr-agent/app.py` are process-local
- [ ] M-1: fixed 60s timeout in `routes/agents.ts`
- [ ] `uc.py` still calls the SQL Statements API
- [ ] `DISABLE_TRACING=1` in rr-agent
- [ ] M-5: polling (2/5/10/30s) instead of push (SSE / LISTEN-NOTIFY)

## 5. Tests and CI

- [ ] Server tests: 3 of 4 suites fail (`ECONNREFUSED :5432`), 30 skipped — need local Postgres or a CI service
- [ ] CI: type-check and backend jobs are `continue-on-error`; no Postgres service; no migration step
- [ ] Run the Playwright e2e suite (6 specs, not run this audit)
- [ ] Server `tsc` reports TS5097 import-extension errors (build script masks with `|| true`)

## 6. Cleanup

- [ ] Delete Vercel files: `vercel.json`, `server/vercel.ts`, `api/handler.mjs`, `.vercelignore`
- [ ] Strip the `vercel.ts` bundle step from the root `build` script
- [ ] Correct docs that claim dual hosting: DATABRICKS_ARCHITECTURE, SOLUTIONS_DESIGN, FINAL_REVIEW, CONTRIBUTION
- [ ] Update `CLAUDE.md` (still describes SQL Statements API; `components/ui/` no longer exists)

## 7. Target-architecture items (roadmap unless time allows)

- [ ] Live-update channel (push, not polling)
- [ ] Agent turn queue in Lakebase (H-5)
- [ ] AI Gateway (availability unchecked on Free Edition)
- [ ] Tracing + automated quality evaluation
- [ ] Vector Search index + sync job (`indexed_at` never set) + search agent
- [ ] Lakeflow Jobs orchestration
- [ ] Bronze / silver / gold declarative pipeline
- [ ] Unity Catalog tags + policies (`UNITY_CATALOG_ENFORCEMENT.md` is a draft only)
- [ ] Governed functions (find similar RRs) — `uc.py` uses keyword `ILIKE`
- [ ] Natural-language ops querying (Genie)

## 8. Blocked by Free Edition (not engineering work)

- Databricks SSO login (Phase 2) and per-user identity forwarding (Phase 3)

## Not verified this audit

Live Lakebase tables/RLS/row counts, runtime API behavior, e2e suite, rr-portal install error cause.
