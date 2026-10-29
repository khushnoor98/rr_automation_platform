# Plan: align the RR Document and the analytics with the Databricks release-note template

Revised 2026-10-27. **Plan only; no application code has been changed for this plan** (two unfinished edits exist in the working tree, see section 1). Source: the Databricks release-note template the user shared (sections 1 to 11), `RRDocumentPage.tsx`, `RRDocumentFullPage.tsx`, `PrivacyChecklist.tsx`, `server/routes/rrs.ts`, and the analytics scripts. Items marked **assumption** need the in-charge's confirmation.

## 0. Decisions needed before building

| # | Decision | Default used in this plan |
|---|---|---|
| D1 | Retention approval threshold: 7 days (template) or 1 year (portal today) | **7 days**, one constant (`RETENTION_APPROVAL_DAYS`), changeable in one line |
| D2 | Which fields become required (section 3.4) | The list in 3.4; review it, since every required field raises the send-back rate |
| D3 | ARB: re-type the details, or take number, date and status from the ARB registry we already built | **Take them from the registry**: number, name, date, status, attendees, host (shown as approved by), development lead and the linked use case. Type only what the registry lacks: ARB cluster type and the approval mail |
| D4 | Work on a branch and merge to `main` only when verified | **Yes.** A push to `main` runs the CI deploy to production |
| D5 | Scope: Normal RR only now; Minor RR and Bug Fix later | **Normal RR only** |

## 1. Starting state

- `main` is pushed (`dfa89ea`). The live apps run the 24 Oct deployment.
- Two **unfinished, uncommitted** edits from an earlier attempt: `src/app/components/shared/docConfig.ts` (new) and `PrivacyChecklist.tsx` (retention wording, two new props). They are the start of Phase A. Recommended: move them onto the feature branch and keep them, or revert them; either is one command.
- Facts the plan relies on (all checked in code):
  - Document fields are free-form keys (`DOC_KEY` in `server/routes/rrs.ts`), stored one row per key. **No database migration is needed for new or renamed fields.**
  - A table field is saved as JSON rows keyed by **column name**. If a table's columns are renamed under the same key, the old values stop showing and the next save would drop them. **Rule: any table whose columns change gets a new key; the old key is left alone.**
  - The linked ARB is already available to the form (`useDocumentContext`: number, name, status, schedule date).
  - Tabs are built from `SECTION_META` (order = tab order). It is used only by the two document files.
  - **A send-back already records why.** `PATCH /rrs/:id/stages/:stageId` with `status = revise` stores the reviewer's per-field flags and comments as JSON in `rr_stage_transitions.detail`. The analytics just do not read it yet (Phase B).

## 2. Working rules

1. Work on branch `rr-template-alignment`. Merge to `main` (which deploys) only after Phase A is verified.
2. Data is never deleted. Hidden fields keep their stored values.
3. One phase at a time; stop after each for review.
4. Every phase ends with: type check, unit tests, the live masking run, and a short manual walk-through.

## 3. Phase A: the RR Document (Normal RR)

### 3.1 Files
`shared/docConfig.ts` (new), `pages/RRDocumentPage.tsx` (fields, tab list, validation list), `pages/RRDocumentFullPage.tsx` (privacy props), `shared/PrivacyChecklist.tsx`, `src/tests/` (new tests). No database change; one read-only server addition (see 3.3).

### 3.2 Tab order
Introduction, Data Paths, Table Information, Data Flow Diagram, Delivery Checklist, **Impact** (new), Execution Steps, **Infosec**, **Test Results** (Infosec now before Test Results, as in the template).

### 3.3 Field changes

**Add**
| Key | Tab | Field | Type |
|---|---|---|---|
| `intro-cluster-ingestion` | Introduction | Ingestion cluster | choice: Small / Medium / Large |
| `intro-cluster-kpi` | Introduction | KPI compute | short text (for example Serverless) |
| `intro-job-name` | Introduction | Job name (compulsory) | short text |
| `intro-pipeline-name` | Introduction | Pipeline name (optional) | short text |
| `tbl-pii-tag` | Table Information | Databricks tag applied for PII / SPI columns | choice: Yes / No / NA |
| `tbl-pii-verified-by` | Table Information | Verified by | short text |
| `arb-cluster-type` | Table Information | ARB cluster type | choice: Small / Medium / Large / Serverless |
| `arb-mail` | Table Information | ARB approval mail | upload |
| `impact-mail` | Impact | Mail to Databricks stakeholders | upload |
| `impact-is-jdap` | Impact | Is this change JDAP? | choice: Yes / No |
| `impact-jdap-team`, `impact-jdap-sop` | Impact | Team required, SOP | text, upload (only when JDAP) |
| `sys-impact-outside` | Impact | Business impact outside Databricks | text |
| `sys-impact-iso` | Impact | ISO systems impacted (NovelVox, MyJio, Chatbot, IVR, Enterprise) | text |
| `sys-downtime` | Impact | Downtime window required | short text |
| `migration-script` | Execution Steps | Data migration script (for example Distcp) | upload |
| `test-screenshot-connectivity` | Test Results | Connectivity screenshot with TOPs Databricks Prod | upload |
| `test-screenshot-kafka` | Test Results | Kafka connectivity with source (if Kafka) | upload |

ARB number, name, date, status, attendees, host (as approved by), development lead and the linked use case are shown from the ARB registry (derived, not typed). This needs one small read-only addition to `server/routes/documentContext.ts` (attendees, host and lead from the ARB's stored data); nothing is written and the schema is unchanged.

**Replace (new key, old key left in the database)**
| Old key | New key | Why |
|---|---|---|
| `intro-scripts` | `intro-files` | Columns become File Name, Description, Size, Attachment, CI/CD Path |
| `test-stats` | `test-dev-stats` | Columns become Table Name, Avg data size per day, Avg record count per day, Avg files per day, Avg size per file |
| `tbl-arb` (free text) | the `arb-*` fields above | Shown read-only on old RRs that have a value |

**Change (same key)**
| Key | Change |
|---|---|
| `tbl-retention-gt1y` | Label and wording follow `RETENTION_APPROVAL_DAYS` ("Retention more than 7 days?"). The key stays, so the Privacy checklist and old data keep working |
| `dlv-impact` | Moves from Delivery Checklist to the new Impact tab |
| Kafka and ES blocks | Shown only after a "created in this release?" choice |

**Hide (stored values stay)**
`dlv-recon` (Reconciliation Control Logs), `exec-ranger` (Ranger Policies), `test-screenshot-tuning` (Dr. Elephant), `test-screenshot-airflow`.

### 3.4 Required rules (decision D2)
Required: `intro-cluster-ingestion`, `intro-job-name`, `tbl-pii-tag`, the ARB mail and the ARB manual fields, `impact-mail`, `impact-is-jdap`, the retention answer.
Conditional: `tbl-pii-verified-by` when the tag is Yes; `impact-jdap-team` and `impact-jdap-sop` when JDAP is Yes; `retention-approval` when retention exceeds the threshold.
Optional: pipeline name, KPI compute, outside impact, ISO systems, downtime, migration script, Kafka and connectivity screenshots.

### 3.5 Steps
1. `docConfig.ts`: constants (retention threshold and wording, choice lists).
2. `RRDocumentPage.tsx`: a small choice-button component (reused for Yes/No and cluster sizes) and a short-text input; then the field changes in 3.3, the new Impact tab, the new tab order, and the validation list including the conditional rules.
3. `PrivacyChecklist.tsx` and `RRDocumentFullPage.tsx`: retention wording from the constant, plus a row "Databricks PII tag: applied, verified by X" that also flags a PII-flagged dictionary with the tag set to No.
4. Reviewer mode: flag buttons on every new field (this is what feeds Phase B).
5. Tests: unit tests for the required and conditional rules, the hidden fields, and the retention constant; extend the live run (`e2e-live`) with a save that includes the new fields; confirm the existing masking run still passes 14 of 14.
6. Checks: `tsc`, frontend tests, server tests, live run.
7. Manual walk-through on the local app as author, RR Team, Privacy and TOPs.
8. Merge to `main`, watch CI, then check the live app.

**Rollback:** revert the merge commit. No data or schema changed, so nothing else is needed.

## 4. Phase B: use the send-back reasons in the analytics
The portal already stores flagged fields and comments per send-back (section 1). Work needed, none of it in the portal:
1. Silver view that reads `rr_stage_transitions.detail` (JSON of `field key → comment`).
2. A mapping from field key to template section (for example `tbl-dict` to Table Information).
3. Gold table `fact_send_back_field`: RR, stage, field key, section, comment length (comment text stays out of Gold).
4. A send-back with no flagged field is counted as "no field given".

## 5. Phase C: mock RRs and dashboard follow the same fields
1. `analytics/seed.py`: give each generated RR a document profile (cluster size, table and topic counts, PII tag, retention over 7 days, ARB present and its lag, downtime, JDAP, completeness at submission) and, for each send-back, flagged fields from the template sections. All rates are **assumptions**.
2. Gold `fact_rr_profile` plus the Phase B table.
3. Dashboard: Quality gets "send-backs by template section"; Overview and Teams get approval time against complexity and Privacy wait against PII count.
4. Rebuild order: seed, Silver, Gold, dashboard push, check numbers against the generator.

## 6. Phase D: Minor RR and Bug Fix
Same template comparison for their forms, after Phase A is in use.

## 7. Order and stop points
A (stop, review) then B and C (stop, review) then D. Rough effort, an estimate only: A about half a day, B about two hours, C about half a day.

## 8. Risks
- Many new required fields raise the real send-back rate. Start with the 3.4 list and review it after real use.
- Changing a table's columns under the same key would silently drop old values. Prevented by the new-key rule.
- A push to `main` deploys to production. Prevented by working on a branch.
- The template is Normal-RR-shaped; Minor and Bug Fix differ until Phase D.
- Mock rates are assumptions; the dashboard should keep its "Demo data" label until real data replaces them.
