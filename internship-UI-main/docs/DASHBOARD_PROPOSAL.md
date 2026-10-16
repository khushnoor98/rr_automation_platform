# RR Dashboard — proposal (tables, KPIs, filters, layout, mock data)

Drafted 2026-10-16 from the live schema (65 tables in `rr_portal`), `RR_PROCESS_MAP.md`, `SOLUTIONS_DESIGN.md` and the working Bronze/Silver/Gold slice (`docs/MEDALLION_DESIGN.md`, `analytics/*.sql`). Items marked **assumption** are proposals for the in-charge to confirm; nothing here is a stated business rule unless it says so.

## 1. What the process gives us to measure

An RR moves through approval stages owned by three teams, then (for approved RRs) five post-deployment follow-up steps owned by four roles:

- **Approval stages** (`rr_approval_stages`, `rr_stage_transitions`): `rr-team` → `privacy` → `tops` (default order; Minor RR and the "regularised by TOPs" case differ). Stage status: pending, reviewing, approved, revise.
- **RR state** (`rr_current_state`): draft, pending (no stage started), in_progress, completed, rejected (any stage in revise).
- **Post-deployment** (`rr_deployment_stages`, `rr_deployment_transitions`, `rr_live_tracker`): pipeline verification (RR Team), entity linking (Data Engineer), data dictionary (PDM), validation (RR Team), close (RR Team). Status: pending, in_progress, done. There is **no failure state**.
- **People:** one login per role today (8 users). Team-level and person-level views need more people; see mock data.

What this means for the questions asked: the process has approve and send-back, but **no "rejected for good" outcome** and **no deployment failure**. KPIs must be defined around what the data can actually say.

## 2. All 65 tables: what they hold and whether the dashboard needs them

Tier: **Core** = needed for dashboard v1. **Next** = valuable, build after v1. **Context** = used only to label other data. **No** = not for the dashboard (reason given).
Rows today are small (8 submitted RRs, 19 drafts, 33 stage events); value is judged by what the table will hold once the portal is in real use.

### Approval workflow and the RR itself

| Table | Expected content | Tier | Why |
|---|---|---|---|
| `rrs` | One row per RR: title, type, status, area path, iteration, ETA, deployment type, vertical, platform, effort hours, owner, timestamps | **Core** | The subject of every KPI and filter (type, ETA, owner, vertical, platform) |
| `rr_current_state` | One row per RR: draft / pending / in_progress / completed / rejected, on-hold since | **Core** | The "status" filter and the headline counts |
| `rr_approval_stages` | One row per RR per stage: status, order, who and when | **Core** | Queue per team ("pending approvals"), who is waiting on whom |
| `rr_stage_transitions` | Append-only log of every stage status change with actor and time | **Core** | The richest table: approval time, rework, turnaround, trends. Everything time-based comes from here |
| `rr_members` | RR to developer / lead / PDM mapping (email) | Next | Per-person views; email dropped in Gold |
| `rr_use_case_link`, `use_cases` | RR to use case; use case title, vertical, platform, priority, owner | Context | Grouping RRs by use case and business area |
| `arbs`, `arb_meetings`, `arb_numbers` | Architecture review boards: number, status, schedule, meetings, approved or rejected | Next | ARB turnaround and rejection rate (Normal RR only). `arb_numbers` is a legacy blob: No |
| `approval_requests` | Generic approval requests per RR (type, JSON data, status) | Next | Extra approval volumes, once its types are defined |
| `stage_role_permissions` | Which role may act on which stage | Context | Maps a stage to its owning team for team breakdowns |
| `users` | Login accounts: name, role (also username, password hash, email) | Context | Names and roles only; the password hash and email never go to Gold |

### Post-deployment tracking

| Table | Expected content | Tier | Why |
|---|---|---|---|
| `rr_deployment_stages` | Per RR: 5 follow-up steps, status, who, when | **Core** | Time from approval to close; which step is the bottleneck |
| `rr_deployment_transitions` | Log of each follow-up step change | **Core** | Step durations (same role as stage transitions) |
| `rr_live_tracker` | Per RR: went live, retired | **Core** | Time to live, lifetime of a change |
| `tops_deployment_info` | CR number, executor, presentation date, planned deployment | **Core** | Planned vs actual deployment, load per executor |
| `bcr_codes` | Issued BCR codes (never reused) | Next | Issue volume |

### Document content (the RR form), typed copies

These typed tables are empty because the UI saves each field as JSON in `rr_document_sections`. They would give a **complexity profile per RR** (how many tables, topics, scripts), the only data-based way to talk about "risk". Not in v1: "risk" has no definition yet, and the tables need the typed projection extended first.

| Tables | Expected content | Tier |
|---|---|---|
| `rr_source_table_rows`, `rr_final_table_rows`, `rr_impacted_table_rows`, `rr_bugfix_impacted_table_rows`, `rr_table_freq_rows` | Source, final and impacted tables with owners and refresh frequency | Next (complexity: counts only) |
| `rr_data_path_rows`, `rr_kafka_topic_rows`, `rr_es_index_rows`, `rr_job_mapping_rows` | Data paths, Kafka topics, Elasticsearch indexes, job mappings | Next (complexity: counts only) |
| `rr_dag_file_rows`, `rr_script_rows`, `rr_component_rows`, `rr_cicd_rows`, `rr_ad_group_rows`, `rr_dag_attachment_rows`, `rr_delivery_artifact_rows`, `rr_deployment_property_rows` | Pipeline files, scripts, components, CI/CD, AD groups, delivery artefacts | Next (complexity: counts only) |
| `rr_steps` | Execution, rollback and sanity steps | Next (count per RR) |
| `rr_kpi_rows`, `rr_reconciliation_rows`, `rr_dfd_reference_rows` | KPIs declared by the RR, reconciliation controls, DFD references | No: describe the release's own content, not the process |
| `rr_use_cases`, `rr_related_links`, `rr_work_item_links` | Use case text, links, work item ids | No: text and links, low analytic value |

### Privacy and files

| Table | Expected content | Tier | Why |
|---|---|---|---|
| `rr_sample_rows` | Sample values per RR (masked on save) with `is_pii` and reason | Next (counts only) | Privacy team workload: PII columns per RR. **Values never go to Gold** |
| `rr_dictionary_rows` | Column dictionary with PII flag | Next (counts only) | Same |
| `rr_attachments` | File metadata: name, type, size, who uploaded | Next | Evidence completeness (is the Infosec mail attached?) |
| `rr_attachment_blobs` | The file bytes | **No** | Raw files, not analytic |
| `rr_document_sections` | Every typed form field as text/JSON | **No** | Free text, may be sensitive; search handles it |
| `rr_sample_data_rows`, `rr_table_sample_rows`, `rr_data_dictionary_rows` | Legacy duplicates of the sample and dictionary tables | **No** | Empty and unused |

### Registry, dependencies and collaboration

| Table | Expected content | Tier | Why |
|---|---|---|---|
| `id_ledger`, `id_counters` | Every issued number (UC, ARB, RR) with status used, voided, reserved | Next | Registry health: numbers reserved but never used, void rate |
| `source_access_requests` | Access requests to a database owner with status and denial reason | Next | Cross-team delay and denial rate |
| `impact_notifications` | Impacted-team sign-offs with status and rejection reason | Next | Same |
| `owned_databases` | Databases each owner manages | Context | Who can approve source access |
| `chat_messages` | Review chat per RR and stage | Next (counts only) | Back-and-forth volume per stage (a rework signal); text excluded |
| `notifications`, `notification_user_state` | Alerts and read/dismissed state | **No** | Plumbing |
| `saved_teams`, `saved_team_members` | Reusable team templates | **No** | Convenience data |

### AI and search

| Table | Expected content | Tier | Why |
|---|---|---|---|
| `rr_summaries` | AI summaries with sign-off status | Next | Adoption and sign-off time |
| `rr_index_content` | Chunks queued for search indexing | Next (no text) | Index lag |
| `rr_search_threads`, `rr_search_turns`, `rr_search_results` | Search conversations and clicks | Next | Search usage and click-through, once search exists |

**Summary (65 tables):** **8 Core** tables drive the v1 dashboard (`rrs`, `rr_current_state`, `rr_approval_stages`, `rr_stage_transitions`, `rr_deployment_stages`, `rr_deployment_transitions`, `rr_live_tracker`, `tops_deployment_info`). **5 Context** tables only label them (`users`, `stage_role_permissions`, `use_cases`, `rr_use_case_link`, `owned_databases`). **36 Next** tables add depth later (complexity, privacy counts, registry, dependencies, AI). **16 No** tables are never used for the dashboard (files, free text, plumbing, legacy duplicates).

## 3. KPIs

Definitions below are computable from the Core tables today. The proposal in the "Decision" column is what I would build unless the in-charge says otherwise.

| KPI | Definition | Source | Decision / open question |
|---|---|---|---|
| **Total RRs** | Submitted RRs (have an RR number) in the filter | `rrs` | Drafts excluded and shown separately as a funnel (created, submitted, still draft). Confirm |
| **Pending approvals** | RRs with a stage currently `reviewing`, per team, plus oldest waiting time | `rr_approval_stages` | In the portal "pending" means no stage has started; this KPI means "waiting on a team". Name it "Awaiting approval" to avoid confusion |
| **Overdue RRs** | Not completed and past ETA | `rrs.eta`, state | **Assumption:** ETA is the due date. Open: is there a per-stage SLA (for example 2 working days)? If yes, add "stage waiting beyond SLA" |
| **Average approval time** | Days from first stage event (submission) to the last approval, completed RRs only; median shown next to the mean | `rr_stage_transitions` | Open: end point = final TOPs approval, or deployment closed? Proposed: final approval, with post-deployment shown separately |
| **Stage turnaround** | Hours a stage spends in `reviewing` before approve or revise, per team | `rr_stage_transitions` | Shows which team is the bottleneck |
| **Approval success rate** | There is no final "rejected". Proposed as **first-time approval rate** = reviews approved without a send-back / all reviews, per team | `rr_stage_transitions` | Open: confirm this meaning |
| **Rework rate** | Share of submitted RRs sent back (`revise`) at least once | `rr_stage_transitions` | Confirm that any send-back counts |
| **Throughput** | RRs completed per week and month | `rr_stage_transitions` | Shows capacity over time |
| **Approver workload** | Open and completed reviews per reviewer | `rr_approval_stages`, `users` | Only meaningful with several users per team |
| **Post-deployment time** | Days from final approval to "close", and time per follow-up step | `rr_deployment_*` | Shows the manual tail of the process |
| **ETA slippage** | Share of RRs whose ETA was changed, and the reasons | `rrs.eta_change_reason` | Needs ETA history for "by how much" (Bronze has it) |
| **Effort accuracy** | Estimated vs actual dev and release hours | `rrs` | Low fill rate in the data today; show only if the in-charge wants it |
| **Change success rate** | Deployments without failure | none | **Not measurable**: the process has no failure outcome. Ask whether one should be added |

## 4. Filters

| Filter | Field | Note |
|---|---|---|
| Date range | Submission date (default), with completion date as an alternative | Applies to every chart |
| Status | RR state: in progress, completed, rejected (sent back), pending | |
| Release type | `rr_type` (Normal, Minor, Bug Fix), also `deployment_type` (automated, hybrid, manual) | |
| Team | Approving team (RR Team, Privacy, TOPs) for queue and turnaround charts | Users have only a role, not a department |
| Requester | RR owner (`created_by`) | |
| Business vertical, platform | `rrs.business_vertical`, `rrs.platform` | Fully populated today |
| Area path | `rrs.area_path` (the delivery team's path in Azure DevOps) | The closest thing to "requesting team" |

## 5. Dashboard layout (answer to "trends, team breakdown, RR details?")

Yes to all three, as four pages and one drill-through:

1. **Overview:** KPI tiles (Total, Awaiting approval, Overdue, Avg approval time, First-time approval rate), RRs per month by type, approval-time trend (median and 90th percentile), draft funnel.
2. **Teams and queues:** waiting per team and oldest wait, stage turnaround per team, approver workload, throughput per week.
3. **Quality:** rework rate trend, send-backs by stage, ETA slippage with reasons.
4. **After deployment:** time to close, duration per follow-up step, planned vs actual deployment.
5. **RR detail** (drill-through from any chart): one RR's timeline of stage events, current stage status, deployment steps.

**Who sees what (assumption, to confirm):** admin and RR manager see everything. RR Team, Privacy and TOPs see only their own queue and turnaround. Developers and PDMs see only their own RRs. **Unity Catalog cannot enforce this per role on Free Edition** (the portal roles are not Databricks identities), so the role-scoped views live inside the portal, enforced by the server (as `/rrs/stats` already is). A Databricks AI/BI dashboard on Gold is an admin tool.

## 6. Mock data (built 2026-10-16, `analytics/seed.py`)

Purpose: demo and develop the dashboard until real volume exists. Decision 1: synthetic now, real later, always labelled "Demo data". **Every rate and duration below is an assumption** to be replaced by real values from the in-charge.

- **Where:** schema `rr_analytics.bronze_seed`, tables shaped like Bronze (`lb_<table>_history`), merged in Silver with an `is_seed` flag. Nothing in the live portal or database reads it (checked: no application code references `rr_analytics`). Remove everything with `DROP SCHEMA rr_analytics.bronze_seed CASCADE`.
- **Volume:** 228 submitted RRs over the last 12 months (volume grows over the year, weekdays only, busier near month end) plus 80 drafts that were never submitted. 29 demo users: 12 developers, 4 PDMs, 4 RR Team, 3 Privacy, 3 TOPs, 2 managers, 1 data engineer; one RR Team reviewer takes about 35% of reviews.
- **Mix:** 62% Normal, 28% Minor, 10% Bug Fix. Each Bug Fix is linked (`parent_rr_id`) to a distinct completed earlier RR, 3 to 40 days after it completed, so about 11% of completed RRs have a later bug fix (defect escape).
- **Process:** follows the code, not the diagrams: **every RR type goes through the same three stages** (RR Team, Privacy, TOPs); the first is `reviewing` at submission; the next becomes `reviewing` automatically when the previous is approved (a system event); a sent-back stage is returned to `reviewing` by its reviewer, then approved. The Minor-RR single-stage and "regularised by TOPs" orders described in the process docs are not implemented in the code and are not simulated.
- **Durations (business days, log-normal, spread 0.8):** medians RR Team 1.5, Privacy 1.0, TOPs 2.0; Normal x1.2, Minor x0.85, Bug Fix x0.7. A send-back is fixed in a median 1.5 days.
- **Send-backs:** per stage 12% / 6% / 4% (x1.2 Normal, x0.8 Minor, x0.7 Bug Fix); a sent-back review is sent back again with 25% probability. Result: about 25% of RRs have at least one send-back.
- **A story in the data:** Privacy has a backlog in June 2026 (reviews take 3x as long): about 112 hours in review against about 30 in a normal month, with July still elevated.
- **Outcome now:** 201 completed (88%), 20 in progress (9%), 7 sent back and never returned (3%). Three percent of RRs have one stage that nobody ever decides, and three percent are sent back and abandoned: these are the stale RRs behind decision 4's stale flag.
- **Deployment:** 189 of the 201 completed RRs (94%) have a live record and the five follow-up steps (medians 1.0 / 2.0 / 2.0 / 1.0 / 0.5 business days); recent ones are still in a step. No failures are invented. About 5% of live RRs are retired.
- **ETA:** 7 to 30 days after submission; about 25% slip once with a reason.
- **Effort:** estimates for all RRs, actuals for about 60% of completed ones.
- **Reproducible:** fixed random seed (20261016) and a fixed "now" (2026-10-16 12:00). Rebuild with `python analytics/seed.py`, then `python analytics/build_silver.py` and `python analytics/dbsql.py --file analytics/silver.sql` and `gold.sql`.
- **Verified:** with demo rows excluded, Gold is unchanged (8 real RRs, all in progress). Demo totals in Gold equal the generator's (201 / 20 / 7, 56 RRs with a send-back, 308 created = 228 submitted + 80 drafts). First-time approval: RR Team 89%, Privacy 91%, TOPs 96%. Average cycle: Normal 12.6 days, Minor 6.7, Bug Fix 6.4.

## 7. Decisions needed from the in-charge

1. Synthetic data acceptable, or a real anonymised sample?
2. Approval time ends at final TOPs approval, or at deployment close?
3. "Overdue": measured against ETA, or a per-stage SLA (what value)?
4. "Approval success": first-time approval rate OK? Should the process have a final rejected state?
5. Should a deployment failure outcome be added so change success can be measured?
6. Who sees the dashboard, and are the gate teams limited to their own queue?
7. Is the Databricks AI/BI dashboard for admins enough, or must the numbers also appear inside the portal for every role?

## 8. Decisions log

| # | Question | Decision | Date |
|---|---|---|---|
| 1 | Synthetic data or a real anonymised sample? | **Both, in order.** Build and demo on synthetic data now (separate schema, `is_seed` flag, visible "Demo data" label whenever it is included). Swap in or add real data later; the in-charge is asked for real rates (stage durations, send-back rates) to replace the assumed ones | 2026-10-16 (user) |
| 2 | Where does approval time end? | **Measure the segments separately:** approval time (submission to final TOPs approval, the headline KPI), deployment wait (final approval to went live), post-deployment time (went live to close), and end-to-end as the sum in one stacked bar. The in-charge confirms the label only | 2026-10-16 (user) |
| 3 | What does "overdue" mean? | **Both, with different names.** "Overdue" = past ETA and not yet live (headline). "Waiting beyond target" = a stage in review longer than `dim_stage.target_hours`; off until the in-charge gives real targets, demo placeholders (for example 48 h) labelled "demo target". ETA slippage is a separate KPI. In-charge confirms ETA means the go-live date | 2026-10-16 (user) |
| 4 | What is "approval success"? Final rejected state? | **First-time approval rate** (per stage: reviews approved with no send-back first; per RR: clean-pass rate), with average rounds to approval and "currently sent back". The missing final rejected/withdrawn state is logged as an open **process** question for the in-charge, with a stale-RR flag (no activity for 30 days, assumption) as the interim workaround | 2026-10-16 (user) |
| 5 | Change success / deployment failure | **Both, honestly named.** Ship "Defect escape (proxy)" now (share of completed RRs later linked by a Bug Fix RR via `parent_rr_id`, plus time to first bug fix), labelled as a proxy that undercounts. Log a deployment outcome field (succeeded / rolled back / failed, set by TOPs at "mark as deployed") as an open process question. Demo data: about 15% of completed RRs get a Bug Fix 3-40 days later (assumption) | 2026-10-16 (user) |
| 6 | Who sees what | **Tiered.** Admin and RR manager: everything, including team comparisons and per-person figures. RR Team, Privacy, TOPs: overall KPIs plus their own team's detail, no other teams' comparisons and no per-person figures. Developer and PDM: only their own RRs. Hide a team's breakdown when it has fewer than 3 active reviewers (assumption) | 2026-10-16 (user) |
| 7 | Where the dashboard lives | **Both, in phases.** (1) AI/BI dashboard on Gold for the admin; (2) in-portal analytics for manager and admin, server endpoints querying Gold with the app service principal and a role filter, cached; (3) the gate-team and developer views on the same endpoints. Live operational counts keep using `/rrs/stats`. Role filtering lives in one place on the server with per-role tests, because Unity Catalog cannot separate the portal roles on Free Edition | 2026-10-16 (user) |

## 9. Build order from these decisions

1. **Mock data generator** into `rr_analytics.bronze_seed` (decision 1), merged in Silver with `is_seed`; reproducible; includes the rates in section 6 and the Bug Fix lag (decision 5).
2. **Gold additions:** `dim_stage.target_hours` (nullable, demo placeholders), `fact_rr` ETA and overdue flags (decision 3), stage-level first-time-approval and rounds-to-approval (decision 4), segment timestamps for approval / deployment wait / post-deployment time (decision 2), defect-escape proxy (decision 5), stale-RR flag (decision 4).
3. **AI/BI dashboard on Gold** for the admin (decision 7, phase 1): Overview, Teams and queues, Quality, After deployment, RR detail.
4. **In-portal analytics** for manager and admin (phase 2), then gate teams and developers (phase 3), with the role-scoping tests (decisions 6 and 7).
5. **Super Admin page** rewired off its fake numbers (live counts from `/rrs/stats`).

## 10. Questions that still need the in-charge (trimmed)

1. Does "approval time" in your vocabulary mean submission to final TOPs approval? (label only)
2. Does ETA mean the go-live date? (label only; changes where "overdue" stops)
3. Real values: typical stage durations, send-back rates and any stage targets (to replace the demo assumptions and fill `target_hours`).
4. Should the process get a final rejected or withdrawn state? (process decision)
5. Should TOPs record a deployment outcome (succeeded / rolled back / failed)? (process decision)
6. A real anonymised sample of RRs, when available, to replace or sit beside the demo data.
