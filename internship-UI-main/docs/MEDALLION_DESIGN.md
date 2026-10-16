# Medallion design — Bronze, Silver, Gold for the RR analytics

Written 2026-10-16 from a read-only analysis of the live Lakebase database (`rr_portal`, 56 tables) and `RR_PROCESS_MAP.md`, `SOLUTIONS_DESIGN.md`, `FINAL_PRESENTATION.md`. **Design only, nothing built.** Status of each claim is marked: **verified** (checked against the workspace), **assumed**, or **open**.

## 1. What the analysis found

| Finding | Status |
|---|---|
| Only 8 submitted RRs (all Normal, all in progress) + 19 drafts (14 untitled test leftovers, 10 created on 2026-09-22). 33 stage transitions, 5 of them human decisions. No revise, no completed RR, no Minor/Bug Fix RR, no deployment event | verified |
| ~35 of 56 tables are empty. Most are the typed `rr_*_rows` tables from the original schema; the UI saves document content as JSON in `rr_document_sections`, so they never fill | verified |
| `rrs.completion_pct`, `rr_team_member` and the effort-hours columns are almost unused | verified |
| Lakebase project is Postgres 17 with autoscaling, database `databricks_postgres`, 7-day history retention | verified |
| The feature is **Lakebase Change Data Feed (CDF)**, Public Preview (docs also call it Lakehouse Sync). It reads the Postgres WAL and writes `lb_<table>_history` Delta tables: source columns plus `_pg_change_type` (insert / delete / update_preimage / update_postimage), `_pg_lsn`, `_pg_xid`, `_timestamp`, flushed about every 15 s. These are change rows, **not** SCD2 validity columns, so Silver builds the current/valid-from-to view. Needs `REPLICA IDENTITY FULL`; one feed per schema; a table needs at least one row; adding/dropping/retyping a column triggers a full re-snapshot of that table. **Free Edition: needs a catalog whose managed storage is an external location (default-storage catalogs are not supported)** | from docs, **not yet tried here; the external-location requirement may block us** |

**Selection rule (decided with the user):** tables go to Gold by the insight they will carry once real data exists, **not** by today's row count. The mock RR seed is still to come, so empty tables are judged on purpose.

## 1a. Decision history: Bronze is Lakebase CDF (working since 2026-10-16)

CDF first refused the workspace because its catalogs use Databricks-managed default storage. Free Edition turned out to allow storage credentials, external locations and catalogs on them, so we attached our own S3 bucket (see `docs/ANALYTICS_STORAGE_SETUP.md`), created catalog `rr_analytics` on it, and started the feed. **Verified:** 65 `lb_*_history` tables; a test RR's insert, 7 updates and delete all appeared within seconds. The scheduled-copy fallback described earlier is **not needed** and was not built. The feed copies every table in the schema, including `users` (password hash) and attachment bytes; nothing is granted to anyone but the owner on `rr_analytics`, and Silver/Gold never read those two.

## 2. Layers

- **Bronze (scheduled copy, replaces the CDF plan above):** a scheduled serverless job copies only the columns Gold needs from Lakebase into `workspace.rr_analytics_bronze`, stamping each load with `_loaded_at`. Preferred route, **not yet verified**: read the Lakebase tables through the already-registered Unity Catalog catalog `rr_lakebase` (`INSERT INTO ... SELECT ... FROM rr_lakebase.rr_portal.<table>`), which needs no connection code. That requires the Postgres role Unity Catalog uses (`shravanidhus1@gmail.com`) to have USAGE on `rr_portal` and **column-level** SELECT on the chosen tables, so `users.password` and the attachment bytes are never readable (`GRANT SELECT (id, name, role) ON rr_portal.users`). Append-only tables (stage/deployment transitions, id ledger) are loaded incrementally by timestamp; small mutable tables are loaded as a full snapshot per run; deletes are caught by comparing ids between runs. If the catalog read does not work, the portal server can do the copy through the SQL Statements API instead. (Original CDF text follows for reference:) the CDF `lb_<table>_history` tables, unchanged. This captures deletes and all intermediate values, which a "rows changed since" copy would miss (RRs cascade-delete). **Open: the feed is per schema, so it may copy every table in `rr_portal`, including `users.password` and the attachment blobs. Confirm in the spike whether tables can be excluded; if not, the feed target must be locked down and Gold must never read those two tables.**
- **Silver:** per table, the latest non-deleted version of each row, typed, deduplicated, drafts flagged (`is_draft`), test data flagged. No business logic.
- **Gold:** the facts and dimensions in §3. Governed, PII-free, the only layer dashboards and Genie read.

## 3. Gold model

### Facts

| Gold table | Sources | Insight it carries |
|---|---|---|
| `fact_rr` | `rrs`, `rr_current_state`, `rr_use_case_link`, arb number | RR volume by type / vertical / platform / month; ETA and ETA-change reasons (slippage); estimated vs actual effort; regularised-by-TOPs rate; infosec approval state; bug-fix vs parent RR. **Submitted RRs only**; drafts counted separately for the draft-to-submitted funnel |
| `fact_stage_event` | `rr_stage_transitions`, `rr_approval_stages` | Time in each stage, per-team turnaround, **rework rate** (to_status = revise), human vs system events, current queue per team |
| `fact_deployment_event` | `rr_deployment_transitions`, `rr_deployment_stages`, `rr_live_tracker` | Time from approved to deployed to closed, duration of each of the 5 follow-up steps, time live, retirement. Empty today, central to "change success" |
| `fact_deployment_plan` | `tops_deployment_info`, `bcr_codes` | Lead time from CR presentation to planned deployment, load per CR executor, BCR codes issued |
| `fact_id_allocation` | `id_ledger`, `id_counters` | Numbers issued / used / voided / reserved-but-unused per kind (UC, ARB, RR) per year: registry health, void rate |
| `fact_dependency_request` | `source_access_requests`, `impact_notifications`, `approval_requests`, `arb_meetings` | Cross-team friction: how long source access / impact sign-off takes, denial and rejection rates. Empty today |
| `fact_rr_complexity` | counts only, from the typed tables: source/final/impacted tables, Kafka topics, ES indexes, data paths, KPIs, components, scripts, DAG files, AD groups, execution/rollback/sanity steps | **The only data-based answer to "risk"**: a complexity score per RR. Needs the typed projection extended first (see §5) |
| `fact_pii_profile` | `rr_sample_rows`, `rr_dictionary_rows`, aggregated | Per RR: number of columns, PII columns, values masked, by reason. **Counts only, never values.** Gives the Privacy team its workload and makes the Unity Catalog value mask unnecessary for Gold |
| `fact_ai_usage` | `rr_summaries`, `rr_index_content` (no text), `rr_search_threads/turns/results`, `chat_messages` (counts) | Summaries generated / approved / rejected / stale and sign-off time, index lag, search volume and click-through, review chat activity |

### Dimensions

| Gold table | Sources | Notes |
|---|---|---|
| `dim_user` | `users` | **id, name, role only.** No password, no email, no username |
| `dim_rr_member` | `rr_members` | RR to person and role (developer / lead / pdm); a bridge, email dropped |
| `dim_use_case`, `dim_arb` | `use_cases`, `arbs` | Business vertical, platform, priority, owner |
| `dim_stage` | `stage_role_permissions` and stage order | Which role owns which stage |
| `dim_date` | generated | Calendar and working-day attributes |

### Deliberately **not** in Gold

| Source | Why |
|---|---|
| `users.password` | Secret hash |
| `rr_attachment_blobs`, `rr_attachments` content | Raw files |
| `rr_sample_rows` / `rr_sample_data_rows` / `rr_table_sample_rows` **values** | PII risk; only the counts above go to Gold |
| `rr_document_sections.value`, `rr_index_content.chunk_text`, chat and summary **text** | Free text, may carry sensitive content. Text for search goes to Vector Search, not Gold |
| `notifications`, `notification_user_state`, `saved_teams`, `saved_team_members` | Operational plumbing, little analytic value |
| `rr_sample_data_rows`, `rr_table_sample_rows` (legacy) | Unused duplicates of the sample tables |

## 4. Metrics this model can answer

Cycle time (submit to final approval, per stage, per team), rework rate, approver turnaround, queue length per team, RR volume by type / vertical / platform, ETA slippage, estimate vs actual effort, draft-to-submitted funnel, change success and time to close, CR lead time, registry void rate, dependency delay, complexity score, PII workload, AI summary adoption. Definitions to confirm with the in-charge: cycle time end-point, what counts as rework, how "risk" is scored.

## 5. Dependencies and risks

1. **Typed tables must be filled** for `fact_rr_complexity` and `fact_deployment_*`. Today the UI writes JSON, so the typed tables are empty. Same fix as the sample/dictionary tables: project from the saved document (migration 0011 / `projectSamples.ts` pattern) for the other tables in §3. **Open.**
2. **Mock RR seed** is needed for any chart to show a trend: spread over 6-12 months, all three RR types, revise loops, uneven team loads, deployments, dependency requests. It must go through the real routes or write both the JSON and typed tables. **Open.**
3. **(Superseded by §1a.)** CDF is Public Preview and was not tried in this workspace; a workspace admin must enable it on the Previews page, and the destination catalog needs external-location storage (§1). If Free Edition cannot provide that, fall back to a scheduled batch copy (full snapshot of the small mutable tables, incremental by `created_at` for append-only tables; deletes then need a periodic reconcile). Spike: set `REPLICA IDENTITY FULL` on one table (as the owner role `rr_portal_app`), start the sync into a new UC schema, change a row, confirm the history row and a delete. **Open.**
4. **Free Edition limits:** one active pipeline per type, 5 concurrent job tasks, one SQL warehouse (2X-Small), fair-use quota that can pause compute. Plan for one Spark Declarative Pipeline holding Bronze to Gold, refreshed on a schedule. **Assumed.**
5. **Row-level views per role cannot be enforced by Unity Catalog today** (workspace has one human user; the portal's 7 roles are not Databricks identities). The portal enforces the role scoping in the server. Gold keeps `owner_id`, `assigned_to` and `stage_id` columns so a Unity Catalog row filter can be added once real identities exist.
6. **Test data:** drafts and test RRs are flagged in Silver; mock seed RRs need an `is_seed` flag so they can be excluded or removed cleanly.

## 5a. Built so far (2026-10-16)

- **Silver** (`analytics/silver.sql`, views): latest non-deleted version of `rrs`, `rr_stage_transitions`, `rr_approval_stages`, `rr_current_state`, `rr_members` (no email), `rr_use_case_link`, `use_cases`, `arbs`, `id_ledger`, `users` (id, name, role only). UUIDs converted from BINARY to text. Counts match the live database.
- **Gold slice** (`analytics/gold.sql`, views): `dim_user`, `dim_stage`, `fact_rr` (submitted RRs only, with cycle days), `fact_stage_event` (time since previous event, rework flag, system vs human), `fact_stage_status` (who is waiting), `fact_draft_funnel`. Checked against `/rrs/stats`: identical (8 in progress, 4 waiting on RR Team, 4 on Privacy, 0 rework).
- **Views, not tables, on purpose:** data is tiny, always current, no scheduled job against the Free Edition quota. Materialise later if volume needs it.
- **Not built yet:** the remaining facts in section 3, the mock seed, the dashboard.

## 6. Build order

1. Spike Lakehouse Sync on `rrs` and `rr_stage_transitions` (Bronze for two tables).
2. Extend the typed projection for the content tables (§5.1).
3. Mock RR seed (§5.2), including `is_seed`.
4. Silver and Gold pipeline for `fact_rr`, `fact_stage_event`, `dim_user`; check against `/rrs/stats`.
5. Remaining facts, then the AI/BI dashboard on Gold.
6. In-app views (Admin Overview, manager view, per-gate queues) stay on `/rrs/stats` for live numbers.
