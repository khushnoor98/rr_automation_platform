# Plan: align the RR Document with the Databricks release-note template

Drafted 2026-10-27 from the template the user shared (Databricks version, sections 1 to 11) and a read of `RRDocumentPage.tsx`, `RRDocumentFullPage.tsx` and `server/routes/rrs.ts`. **Plan only, nothing changed yet.** Items marked **assumption** need the in-charge's confirmation.

## 1. What the code allows (checked)

- Document fields are free-form: `PATCH /rrs/:id` accepts any `form_data` key matching `DOC_KEY` (`server/routes/rrs.ts`, around line 677), stored one row per key in `rr_document_sections`. **Adding or renaming a field needs no database migration.**
- The page registry is a per-section list of `{ key, label, kind, required, minLength }` in `RRDocumentPage.tsx` (around lines 425 to 485). It drives completeness and the "what is missing" check. The form widgets are separate JSX in the same file.
- Only one other file reads a document key: `RRDocumentFullPage.tsx` reads `tbl-retention-gt1y` for the Privacy checklist. Nothing else in `src`, `server` or `shared` reads the keys being changed.
- Old saved values stay in the database under their old keys. Removing a field from the form hides it; it does not delete data.

## 2. Open questions (assumptions used until answered)

| # | Question | Assumption used in this plan |
|---|---|---|
| 1 | Retention approval threshold: 7 days (this template) or 1 year (portal today)? | **7 days**, kept as one constant so it is a one-line change |
| 2 | Is the Databricks template the one to follow from now on? | Yes |
| 3 | Do Minor RR and Bug Fix get the new fields? | **Normal RR only** in this pass; Minor and Bug Fix are a follow-up |

## 3. Field changes (Normal RR document)

### Add
| Key | Section | Label | Kind | Required |
|---|---|---|---|---|
| `intro-cluster-ingestion` | Introduction | Ingestion cluster (Small / Medium / Large) | short (dropdown) | yes |
| `intro-cluster-kpi` | Introduction | KPI compute (Serverless or other) | short | no |
| `tbl-pii-tag-applied` | Table Information | Databricks tag applied for PII / SPI columns | short (Yes / No / NA) | yes |
| `tbl-pii-verified-by` | Table Information | Verified by | short | yes if tag applied |
| `arb-no`, `arb-cluster-type`, `arb-date`, `arb-attendees`, `arb-approved-by`, `arb-mail` | Table Information | ARB detail (structured, replaces free text) | short x5, upload | yes for a Normal RR |
| `impact-mail` | Impact | Impact mail to Databricks stakeholders | upload | yes |
| `impact-jdap-team`, `impact-jdap-sop` | Impact | Team required, SOP (only when the change is JDAP) | text, upload | conditional |
| `sys-impact-outside` | Business / Systems impact | Business impact outside Databricks | text | no |
| `sys-impact-iso` | Business / Systems impact | ISO systems impacted (NovelVox, MyJio, Chatbot, IVR, Enterprise, other) | text | no |
| `sys-downtime` | Business / Systems impact | Downtime window required | short | no |
| `migration-script`, `migration-sample` | Execution | Data migration script and sample (for example Distcp) | upload | no |

### Change
| Key | Today | Template | Change |
|---|---|---|---|
| `tbl-retention-gt1y` | "Retention over 1 year?" | approval mail if retention is more than 7 days | Relabel; the threshold lives in one constant. Keep the key so the Privacy checklist keeps working |
| `intro-scripts` columns | Script Name, Type, Status, Approver | File Name, Description, Size, Attachment, CI/CD Path | New columns |
| job name | optional in the checklist | **Job name compulsory**, pipeline name optional | Add the two as table columns with a required check on job name |
| Kafka and ES blocks | always shown | only when a topic or index is created | Show behind a "created in this release?" toggle |
| Tab order | Intro, Data Paths, Table Info, DFD, Delivery Checklist, Execution, Test Results, Infosec | Intro, Delivery (paths, tables, ARB, DFD, users), Impact, Business impact, Pre-execution, Execution, Sanity, Rollback, Migration, InfoSec, Test | Re-order and add the Impact and Business-impact tabs |
| `tbl-arb` | one free-text box | structured | Replaced by the `arb-*` fields above; the old key is kept readable for old RRs |

### Hide (not in this template)
`exec-ranger` (Ranger Policies), `dlv-recon` (Reconciliation Control Logs), `test-screenshot-tuning` (Dr. Elephant), `test-screenshot-airflow`. Hidden only; stored values stay.

## 4. Order of work

1. **Registry and forms** (`RRDocumentPage.tsx`): add the new fields, relabel, hide the removed ones, re-order the tabs. One constant for the retention threshold.
2. **Completeness rules:** extend the registry so the "what is missing" list and the submit footer use the new required fields, including the conditional ones (PII verified-by, JDAP team and SOP, retention mail).
3. **Privacy checklist:** keep `tbl-retention-gt1y`; add "PII tag applied and verified by" as a row.
4. **Reviewer mode:** the new fields get flag buttons like the existing ones.
5. **Tests:** unit tests for the registry (required, conditional, hidden fields), and extend the live run (`e2e-live`) with a save that includes the new fields. No schema migration is needed.
6. **Deploy once** and walk through as author, RR Team, Privacy and TOPs.

## 5. Effect on the analytics

The new structured fields are what makes document-aware insights possible. They need a **document profile per RR** in Gold (`fact_rr_profile`):

- cluster size, number of source and final tables, Kafka or ES created (yes or no), PII tag applied, retention over 7 days, ARB present and its lag, downtime required, JDAP flag, attachments present;
- a **completeness score at submission** (share of required fields filled);
- a **send-back reason** tied to the template section at fault.

The send-back reason is not captured by the portal today. It would need one new field when a reviewer sends an RR back (a section picker plus a comment). Without it, "why work comes back" stays unanswerable.

## 6. Mock RRs follow the same fields

Extend `analytics/seed.py` so each generated RR carries a profile with these same fields, plus a section-level send-back reason, so the dashboard and the mock data describe the same aspects. All rates and mixes are **assumptions** until the in-charge gives real values. Planned links (assumed, to be replaced by real ones):

- more tables, a Kafka topic or a downtime window means longer approval;
- more PII columns means longer Privacy wait;
- low completeness means a higher send-back chance.

## 7. Risks

- Renaming a field's meaning without renaming its key can confuse old RRs (retention is the one case; handled by keeping the key).
- Making many new fields required raises the send-back rate in real use. Start with the required set above and review after use.
- Minor RR and Bug Fix will differ from Normal RR until the follow-up pass.
