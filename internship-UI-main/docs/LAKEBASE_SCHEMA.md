# Lakebase Schema Design — RR Creation & Documentation Data

**Status:** Working draft — first cut, for review before any DDL is run.
**Scope:** Normalized Postgres (Lakebase) schema replacing the `rrs.form_data` / `rr_approval_stages.flags` JSON blobs, covering every field a user fills in across RRFormPage, RRDocumentPage, MinorRRPage, and BugFixRRPage.

**Source of truth:** a full field inventory read directly from the four page components and `FormPrimitives.tsx` (not from `rrTypes.ts`, which is stale relative to what the pages actually collect). See §0 for what that inventory found before any schema decisions.

---

## Entity-Relationship Diagram

Final architecture, as of 2026-09-19.

```mermaid
flowchart TB

  %% ── IDENTITY ──
  subgraph SG_ID["🧑 Identity"]
    USERS["USERS<br/>🔑 id"]
  end

  %% ── CORE ──
  subgraph SG_CORE["📄 Core RR"]
    RRS["RRS<br/>🔑 id · 🔗 created_by, rr_team_member,<br/>last_edited_by, parent_rr_id"]
  end

  %% ── DOCUMENT CONTENT ──
  subgraph SG_DOC["📝 Document Content (EAV)"]
    RR_DOCUMENT_SECTIONS["RR_DOCUMENT_SECTIONS<br/>🔑 rr_id+field_key · 🔗 rr_id, updated_by"]
  end

  %% ── REPEATABLE LISTS ──
  subgraph SG_LISTS["📋 Repeatable Lists"]
    RR_USE_CASES["RR_USE_CASES<br/>🔑 id · 🔗 rr_id"]
    RR_RELATED_LINKS["RR_RELATED_LINKS<br/>🔑 id · 🔗 rr_id"]
    RR_WORK_ITEM_LINKS["RR_WORK_ITEM_LINKS<br/>🔑 id · 🔗 rr_id"]
  end

  %% ── SHAPE-DEDUP TABLES ──
  subgraph SG_SHAPES["🔀 Shape-Dedup Tables"]
    RR_SAMPLE_DATA_ROWS["RR_SAMPLE_DATA_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_DATA_DICTIONARY_ROWS["RR_DATA_DICTIONARY_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_DFD_REFERENCE_ROWS["RR_DFD_REFERENCE_ROWS<br/>🔑 id · 🔗 rr_id"]
  end

  %% ── SINGLE-CALL-SITE TABLES (20) ──
  subgraph SG_SINGLE["🧩 Single-Call-Site Tables ×20"]
    RR_KPI_ROWS["RR_KPI_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_COMPONENT_ROWS["RR_COMPONENT_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_SCRIPT_ROWS["RR_SCRIPT_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_DAG_FILE_ROWS["RR_DAG_FILE_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_DATA_PATH_ROWS["RR_DATA_PATH_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_KAFKA_TOPIC_ROWS["RR_KAFKA_TOPIC_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_ES_INDEX_ROWS["RR_ES_INDEX_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_SOURCE_TABLE_ROWS["RR_SOURCE_TABLE_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_FINAL_TABLE_ROWS["RR_FINAL_TABLE_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_JOB_MAPPING_ROWS["RR_JOB_MAPPING_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_TABLE_SAMPLE_ROWS["RR_TABLE_SAMPLE_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_TABLE_FREQ_ROWS["RR_TABLE_FREQ_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_RECONCILIATION_ROWS["RR_RECONCILIATION_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_CICD_ROWS["RR_CICD_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_AD_GROUP_ROWS["RR_AD_GROUP_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_IMPACTED_TABLE_ROWS["RR_IMPACTED_TABLE_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_DELIVERY_ARTIFACT_ROWS["RR_DELIVERY_ARTIFACT_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_DAG_ATTACHMENT_ROWS["RR_DAG_ATTACHMENT_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_DEPLOYMENT_PROPERTY_ROWS["RR_DEPLOYMENT_PROPERTY_ROWS<br/>🔑 id · 🔗 rr_id"]
    RR_BUGFIX_IMPACTED_TABLE_ROWS["RR_BUGFIX_IMPACTED_TABLE_ROWS<br/>🔑 id · 🔗 rr_id"]
  end

  %% ── STEPS & ATTACHMENTS ──
  subgraph SG_STEPS["🛠 Steps & Attachments"]
    RR_STEPS["RR_STEPS<br/>🔑 id · 🔗 rr_id"]
    RR_ATTACHMENTS["RR_ATTACHMENTS<br/>🔑 id · 🔗 rr_id, uploaded_by"]
  end

  %% ── SUMMARIES & SEARCH ──
  subgraph SG_SEARCH["🔍 Summaries & Search"]
    RR_SUMMARIES["RR_SUMMARIES<br/>🔑 id · 🔗 rr_id, signed_off_by"]
    RR_INDEX_CONTENT["RR_INDEX_CONTENT<br/>🔑 id · 🔗 rr_id, summary_id,<br/>section_rr_id+field_key"]
    RR_SEARCH_THREADS["RR_SEARCH_THREADS<br/>🔑 id · 🔗 started_by"]
    RR_SEARCH_TURNS["RR_SEARCH_TURNS<br/>🔑 id · 🔗 thread_id"]
    RR_SEARCH_RESULTS["RR_SEARCH_RESULTS<br/>🔑 id · 🔗 turn_id, rr_index_content_id"]
  end

  %% ── CARRIED-OVER / LEGACY (§7) ──
  subgraph SG_LEGACY["🗂 Carried-Over Operational (§7)"]
    RR_MEMBERS["RR_MEMBERS<br/>🔑 id (fix) · 🔗 rr_id"]
    RR_APPROVAL_STAGES["RR_APPROVAL_STAGES<br/>🔑 rr_id+stage_id · 🔗 rr_id, updated_by"]
    CHAT_MESSAGES["CHAT_MESSAGES<br/>🔑 id · 🔗 rr_id, sender_id"]
    TOPS_DEPLOYMENT_INFO["TOPS_DEPLOYMENT_INFO<br/>🔑 rr_id"]
    SAVED_TEAMS["SAVED_TEAMS<br/>🔑 id · 🔗 owner_id"]
    SAVED_TEAM_MEMBERS["SAVED_TEAM_MEMBERS<br/>🔑 id (fix) · 🔗 team_id"]
    APPROVAL_REQUESTS["APPROVAL_REQUESTS<br/>🔑 id · 🔗 rr_id, owner_id"]
    ARB_NUMBERS["ARB_NUMBERS<br/>🔑 owner_id"]
    NOTIFICATIONS["NOTIFICATIONS<br/>🔑 id · 🔗 rr_id"]
    OWNED_DATABASES["OWNED_DATABASES<br/>🔑 id · 🔗 owner_id"]
    SOURCE_ACCESS_REQUESTS["SOURCE_ACCESS_REQUESTS<br/>🔑 id · 🔗 db_id, requested_by, rr_id"]
    IMPACT_NOTIFICATIONS["IMPACT_NOTIFICATIONS<br/>🔑 id · 🔗 owner_id, rr_id"]
    ARB_MEETINGS["ARB_MEETINGS<br/>🔑 id · 🔗 owner_id, rr_id"]
    SOURCE_APPROVALS["SOURCE_APPROVALS<br/>💀 dead — no FK, unused"]
  end

  %% ── AUTHORIZATION ──
  subgraph SG_AUTHZ["🔐 Authorization"]
    STAGE_ROLE_PERMISSIONS["STAGE_ROLE_PERMISSIONS<br/>🔑 stage_id+role"]
  end

  %% ── EDGES (FK → the table it points to) ──
  RRS --> USERS
  RRS -. "parent_rr_id" .-> RRS
  RR_DOCUMENT_SECTIONS --> RRS
  RR_DOCUMENT_SECTIONS -. updated_by .-> USERS
  RR_USE_CASES --> RRS
  RR_RELATED_LINKS --> RRS
  RR_WORK_ITEM_LINKS --> RRS
  RR_SAMPLE_DATA_ROWS --> RRS
  RR_DATA_DICTIONARY_ROWS --> RRS
  RR_DFD_REFERENCE_ROWS --> RRS
  RR_KPI_ROWS --> RRS
  RR_COMPONENT_ROWS --> RRS
  RR_SCRIPT_ROWS --> RRS
  RR_DAG_FILE_ROWS --> RRS
  RR_DATA_PATH_ROWS --> RRS
  RR_KAFKA_TOPIC_ROWS --> RRS
  RR_ES_INDEX_ROWS --> RRS
  RR_SOURCE_TABLE_ROWS --> RRS
  RR_FINAL_TABLE_ROWS --> RRS
  RR_JOB_MAPPING_ROWS --> RRS
  RR_TABLE_SAMPLE_ROWS --> RRS
  RR_TABLE_FREQ_ROWS --> RRS
  RR_RECONCILIATION_ROWS --> RRS
  RR_CICD_ROWS --> RRS
  RR_AD_GROUP_ROWS --> RRS
  RR_IMPACTED_TABLE_ROWS --> RRS
  RR_DELIVERY_ARTIFACT_ROWS --> RRS
  RR_DAG_ATTACHMENT_ROWS --> RRS
  RR_DEPLOYMENT_PROPERTY_ROWS --> RRS
  RR_BUGFIX_IMPACTED_TABLE_ROWS --> RRS
  RR_STEPS --> RRS
  RR_ATTACHMENTS --> RRS
  RR_ATTACHMENTS -. uploaded_by .-> USERS
  RR_SUMMARIES --> RRS
  RR_SUMMARIES -. signed_off_by .-> USERS
  RR_INDEX_CONTENT --> RRS
  RR_INDEX_CONTENT -. summary_id .-> RR_SUMMARIES
  RR_INDEX_CONTENT -. section_rr_id+field_key .-> RR_DOCUMENT_SECTIONS
  RR_SEARCH_THREADS -. started_by .-> USERS
  RR_SEARCH_TURNS --> RR_SEARCH_THREADS
  RR_SEARCH_RESULTS --> RR_SEARCH_TURNS
  RR_SEARCH_RESULTS -. rr_index_content_id .-> RR_INDEX_CONTENT
  RR_MEMBERS --> RRS
  RR_APPROVAL_STAGES --> RRS
  CHAT_MESSAGES --> RRS
  CHAT_MESSAGES -. sender_id .-> USERS
  TOPS_DEPLOYMENT_INFO --> RRS
  SAVED_TEAMS -. owner_id .-> USERS
  SAVED_TEAM_MEMBERS --> SAVED_TEAMS
  APPROVAL_REQUESTS --> RRS
  APPROVAL_REQUESTS -. owner_id .-> USERS
  ARB_NUMBERS -. owner_id .-> USERS
  NOTIFICATIONS --> RRS
  OWNED_DATABASES -. owner_id .-> USERS
  SOURCE_ACCESS_REQUESTS -. db_id .-> OWNED_DATABASES
  SOURCE_ACCESS_REQUESTS -. requested_by .-> USERS
  SOURCE_ACCESS_REQUESTS --> RRS
  IMPACT_NOTIFICATIONS -. owner_id .-> USERS
  IMPACT_NOTIFICATIONS --> RRS
  ARB_MEETINGS -. owner_id .-> USERS
  ARB_MEETINGS --> RRS

  %% ── COLORS ──
  style SG_ID fill:#FFF3B0,stroke:#B8860B,color:#000
  style SG_CORE fill:#FFDDAA,stroke:#CC7A00,color:#000
  style SG_DOC fill:#B8E6E1,stroke:#0E7C86,color:#000
  style SG_LISTS fill:#C9E4FF,stroke:#2E75B6,color:#000
  style SG_SHAPES fill:#E3D1F4,stroke:#7D3C98,color:#000
  style SG_SINGLE fill:#DDE6ED,stroke:#5B7A99,color:#000
  style SG_STEPS fill:#D3F2D8,stroke:#2E8B57,color:#000
  style SG_SEARCH fill:#FADCE9,stroke:#B03A6B,color:#000
  style SG_LEGACY fill:#E5E5E5,stroke:#7B7D7D,color:#000
  style SG_AUTHZ fill:#FFE0DB,stroke:#C0392B,color:#000

  classDef dead fill:#F5B7B1,stroke:#C0392B,stroke-dasharray: 4 3,color:#641E16
  class SOURCE_APPROVALS dead
```

Notes on tables that appear here but aren't yet specified elsewhere in this doc:
- **`STAGE_ROLE_PERMISSIONS`** (`stage_id+role` PK) — not yet given DDL or a written section below; needed to formalize `canApproveStage()`'s current in-code role/stage matrix (`middleware/auth.ts`) as data.
- **§7 legacy tables' keys** — this diagram is more specific than §7's prose: it calls out that `RR_MEMBERS.id` and `SAVED_TEAM_MEMBERS.id` need fixing (currently app-generated, not real PKs), and marks `SOURCE_APPROVALS` dead (no FK, unused).

---

## 0. What the inventory found, and why it drives this design

Two facts changed the shape of this document from "port the JSON blob to columns" to "design the intended data model":

1. **Most of the RR Document UI doesn't persist today.** `RRFormPage.tsx`'s `collectData()` is fully wired (~31 fields, saved as `form_data`). `RRDocumentPage.tsx` — Introduction, Data Paths, Table Information, DFD, Delivery Checklist, Execution Steps, Test Results, Infosec — never passes `formData`/`onFormChange` into `SectionContent` at all, so nothing in it saves. `MinorRRPage.tsx`/`BugFixRRPage.tsx` persist their plain TextAreas but not their `EditableTable` rows, file uploads, or the `regularisedByTops` boolean. Decision made with the user: **design for the full intended model**, and wire up the missing persistence as part of this work rather than leaving it broken on the new substrate.

2. **The same concept has 2–3 different shapes across pages.** "Sample Data," "Infosec Approval," "Parent RR reference," "Regularised by TOPs," and "Execution/Rollback/Sanity steps" are each modeled differently depending on which page renders them. §3–§5 below pick one canonical shape per concept and note which page's current UI needs to converge on it.

3. **File uploads capture a filename only — no file content, no storage integration exists.** `UploadZone`/`ScreenshotCard` never read or transmit the actual file. Modeling real attachments means adding object storage (Databricks Volumes is the natural fit alongside Lakebase/Unity Catalog), not just a metadata column. Flagged as a build item in §6, not assumed solved by this schema.

---

## 1. Core `rrs` table

One row per release request. Typed columns replace the untyped `form_data` blob for every scalar (non-repeating, non-table) field.

```sql
CREATE TABLE rrs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_id            TEXT UNIQUE,            -- "RR-2026-0147" — NULL until the release-form
                                                  -- gate passes (§15); sequence-backed once minted,
                                                  -- display-only, never a join key
  title                 TEXT NOT NULL,
  rr_type               TEXT NOT NULL CHECK (rr_type IN ('normal','minor','bug-fix')),
  status                TEXT NOT NULL,
  area_path             TEXT NOT NULL,
  iteration             TEXT NOT NULL,

  -- Normal-RR-only identifiers (nullable; only meaningful when rr_type = 'normal')
  user_story_id         TEXT,
  feature_id            TEXT,
  task_id               TEXT,
  arb_number            TEXT,

  -- Deployment
  deployment_type       TEXT CHECK (deployment_type IN ('automated','hybrid','manual')),
  deployment_reasoning  TEXT,                   -- required (app-level) when deployment_type IN ('hybrid','manual')

  -- Business info
  business_vertical     TEXT CHECK (business_vertical IN ('retail','corporate','institutional','wealth','insurance','other')),
  business_vertical_other TEXT,
  platform               TEXT CHECK (platform IN ('web','mobile','api','backend','infrastructure','other')),
  platform_other          TEXT,

  -- Delivery / effort
  eta                    DATE,
  eta_change_reason       TEXT,
  est_dev_effort_hours     NUMERIC,
  est_release_effort_hours NUMERIC,
  actual_dev_effort_hours     NUMERIC,
  actual_release_effort_hours NUMERIC,
  original_estimate_hours NUMERIC,
  remaining_hours          NUMERIC,
  completed_hours          NUMERIC,
  completion_pct            INT,

  -- Parent-RR relationship — collapses 3 divergent shapes (RRFormPage free text,
  -- MinorRRPage mock AutomatedField, BugFixRRPage free text) into one real FK
  parent_rr_id           UUID REFERENCES rrs(id),
  parent_business_use_case TEXT,                -- still free text; no BUC entity exists elsewhere in the app to FK to

  -- Regularised by TOPs — canonical shape is the boolean+reasoning pair already
  -- enforced by the shared RegularisedByTopsSection component (used by Minor/BugFix);
  -- RRFormPage's independent free-text regularisedCase/regularisedByTops fields are
  -- retired in favor of this on migration
  regularised_by_tops    BOOLEAN NOT NULL DEFAULT FALSE,
  tops_reasoning          TEXT,

  -- Infosec approval — canonical 3-way enum (BugFixRRPage's real input shape);
  -- RRDocumentPage's exec-infosec and MinorRRPage's Approvals-tab AutomatedField
  -- become read views of this column, not independent fields
  infosec_approval        TEXT NOT NULL DEFAULT 'pending' CHECK (infosec_approval IN ('approved','pending','not_required')),

  created_by              UUID NOT NULL REFERENCES users(id),
  rr_team_member           UUID REFERENCES users(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_edited_by            UUID REFERENCES users(id),
  last_edited_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_rrs_created_by ON rrs(created_by);
CREATE INDEX idx_rrs_status ON rrs(status);
CREATE INDEX idx_rrs_parent_rr_id ON rrs(parent_rr_id);
```

Notes:
- `id` is a UUID; `display_id` is the human-facing `RR-YYYY-NNNN` string, generated from a real sequence (not `Math.random() * 900`) — fixes H-7 as a side effect of normalization, not a separate patch. As of §15, it's minted once, not at row-creation time — see there for when.
- `est_*`/`actual_*`/effort fields were stored as numeric-strings in React state (`type="number"` inputs never parsed) — typed as `NUMERIC` here; the app layer converts on write.
- Bug Fix RR's `bug-task`/`bug-problem-statement`/`bug-rca`/`bug-technical-fix`/`bug-business-benefit` and Minor RR's `minor-change-desc`/`minor-benefit`/`minor-technical-detail`/`minor-delivery-notes`/`minor-impact-analysis`/`minor-system-impact` are long-form narrative text specific to those two RR types. Rather than 10+ mostly-null columns on the shared `rrs` table, they live in `rr_document_sections` (§2) keyed by `rr_type` — same pattern as the Normal RR document sections, just with a different field set per type.

---

## 2. Document section content — `rr_document_sections`

Every TextArea-shaped field across RRDocumentPage (Introduction, Data Paths free text, Table Information free text, Delivery Checklist free text), MinorRRPage, and BugFixRRPage is a `(rr_id, field_key) → text` pair. Rather than one wide table with 40+ mostly-null columns (most fields only apply to one `rr_type`), this is a narrow table — one row per filled-in field:

```sql
CREATE TABLE rr_document_sections (
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  section     TEXT NOT NULL,     -- 'introduction' | 'data-paths' | 'table-information' | 'delivery-checklist'
                                  -- | 'minor-basic-info' | 'minor-delivery' | 'minor-technical'
                                  -- | 'bug-analysis' | 'bug-impact' | ...
  field_key   TEXT NOT NULL,     -- 'intro-brief' | 'intro-desc' | 'minor-benefit' | 'bug-rca' | ...
  value       TEXT NOT NULL,
  updated_by  UUID NOT NULL REFERENCES users(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (rr_id, field_key)
);
```

This directly replaces every `TextArea`/plain-textarea field cataloged in the inventory (`intro-brief`, `intro-desc`, `intro-benefits`, `intro-scope`, `tbl-retention`, `tbl-arb`, `dlv-dashboards`, `dlv-impact`, all 13 numbered `execution-steps` TextAreas except the two `AutomatedField`s, `minor-change-desc`, `minor-benefit`, `minor-delivery-notes`, `minor-technical-detail`, `minor-impact-analysis`, `minor-system-impact`, `bug-problem-statement`, `bug-rca`, `bug-business-benefit`, `bug-technical-fix`, `bug-impacted-analysis`). A field is only ever a row here if the user actually typed something — no need to pre-provision 40 nullable columns most RRs will never touch.

`AutomatedField`s (`tbl-owner`, `tbl-src-approval`, `tbl-connectivity`, `dlv-users`, `exec-infosec`, `exec-ranger`) are **not** stored here — per the inventory, these are either genuinely system-populated (future integration point, no user data to persist yet) or, in the "mock" cases on MinorRRPage's Basic Info tab, hardcoded UI placeholders that should stay decorative until a real automated source exists — not backfilled with fake schema.

---

## 3. Repeatable list fields — one child table per array field

Straightforward 1:many, all scoped by `rr_id`, ordered by an explicit `row_order` (not insertion order):

```sql
CREATE TABLE rr_use_cases (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  row_order   INT NOT NULL,
  description TEXT NOT NULL       -- min 15 chars enforced at the app layer, same as today
);

CREATE TABLE rr_related_links (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id     UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  row_order INT NOT NULL,
  url       TEXT NOT NULL,
  comment   TEXT
);

CREATE TABLE rr_work_item_links (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id        UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  link_type    TEXT NOT NULL CHECK (link_type IN ('user_story','child_task')),  -- collapses userStoryLinks + childTaskLinks
  row_order    INT NOT NULL,
  work_item_id TEXT NOT NULL,
  comment      TEXT
);
```

---

## 4. Structured table-row content — shared shapes deduplicated

The inventory found the same named-column shape reused verbatim at multiple call sites. Rather than one table per call site (which would just re-encode the current duplication), each distinct **shape** gets one table with a `source_field` discriminator identifying which section/page it came from:

```sql
-- "Sample Data" shape — reused by RRDocumentPage's tbl-sample-data AND infosec-sample,
-- MinorRRPage's Technical tab, and BugFixRRPage's Impact tab (4 call sites, identical columns)
CREATE TABLE rr_sample_data_rows (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id         UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_field  TEXT NOT NULL,   -- 'tbl-sample-data' | 'infosec-sample' | 'minor-technical' | 'bug-impact'
  row_order     INT NOT NULL,
  table_name    TEXT,
  column_name   TEXT,
  sample_value_1 TEXT,
  sample_value_2 TEXT,
  sample_value_3 TEXT
);

-- "Data Dictionary" shape — RRDocumentPage's tbl-dict and infosec-dict
CREATE TABLE rr_data_dictionary_rows (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id         UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_field  TEXT NOT NULL,   -- 'tbl-dict' | 'infosec-dict'
  row_order     INT NOT NULL,
  column_name   TEXT,
  data_type     TEXT,
  nullable      BOOLEAN,
  description   TEXT,
  pii_flag      BOOLEAN          -- feeds Unity Catalog data_classification tagging once Gold exists
);

-- DFD Reference table — RRDocumentPage's dfd-ref and MinorRRPage's "DFD Reference Table"
CREATE TABLE rr_dfd_reference_rows (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id             UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_field      TEXT NOT NULL,  -- 'dfd-ref' | 'minor-dfd-ref'
  row_order         INT NOT NULL,
  reference_dataset TEXT,
  source_system     TEXT,
  version           TEXT,
  owner             TEXT,
  last_validated    DATE
);
```

Every other `EditableTable` in the inventory is single-call-site (no dedup needed) — one table each, same pattern (`rr_id`, `row_order`, named columns matching the UI's column headers):

| Table | Source (page · section/field) | Columns |
|---|---|---|
| `rr_kpi_rows` | RRDocumentPage · `intro-kpis` | kpi_name, target_value, measurement_method, owner |
| `rr_component_rows` | RRDocumentPage · `intro-components` | component, version, environment, owner |
| `rr_script_rows` | RRDocumentPage · `intro-scripts` | script_name, script_type, status, approver |
| `rr_dag_file_rows` | RRDocumentPage · `intro-dag` | file_name, path, version, validated |
| `rr_data_path_rows` | RRDocumentPage · `paths-source` | source_system, source_path, destination, target_path, format |
| `rr_kafka_topic_rows` | RRDocumentPage · `paths-kafka` | topic_name, partitions, retention, producer, consumer |
| `rr_es_index_rows` | RRDocumentPage · `paths-es` | index_name, shards, replicas, mapping_version, status |
| `rr_source_table_rows` | RRDocumentPage · `tbl-src-name` | db, schema, table_name, row_count, refresh_frequency |
| `rr_final_table_rows` | RRDocumentPage · `tbl-final-name` | layer, table_name, description, owner, partition_key |
| `rr_job_mapping_rows` | RRDocumentPage · `tbl-job-mapping` | job_name, source, target, schedule, sla |
| `rr_table_sample_rows` | RRDocumentPage · `tbl-sample` | column_name, sample_value_1, sample_value_2, sample_value_3 |
| `rr_table_freq_rows` | RRDocumentPage · `tbl-freq` | table_name, update_freq, volume_rows_per_day, peak_time |
| `rr_reconciliation_rows` | RRDocumentPage · `dlv-recon` | control_id, control_type, source, target, threshold, status |
| `rr_cicd_rows` | RRDocumentPage · execution-steps #2 | pipeline, repo_url, branch, approver, last_deployed |
| `rr_ad_group_rows` | RRDocumentPage · execution-steps #10 | ad_group, permission_level, environment, expiry |
| `rr_impacted_table_rows` | MinorRRPage · Technical tab ("Impacted Tables") | table_name, layer, impact_type, description |
| `rr_delivery_artifact_rows` | MinorRRPage · Delivery tab | file_name, description, size, attachment_ref |
| `rr_dag_attachment_rows` | MinorRRPage · Delivery tab | dag_name, pipeline, version, status |
| `rr_deployment_property_rows` | MinorRRPage · Delivery tab | file_name, environment, config_key, last_modified |
| `rr_bugfix_impacted_table_rows` | BugFixRRPage · Impact tab | table_name, db_schema, impact_type, row_estimate — **note:** different column set than `rr_impacted_table_rows` despite the similar name; not merged |

All follow the same shape: `id UUID PK, rr_id UUID FK, row_order INT`, then the named columns above (nullable `TEXT`/`INT`/`DATE` as appropriate — not written out individually here to keep this table scannable; happy to produce the full DDL for all of these on request).

---

## 5. Execution / Rollback / Sanity steps — one canonical model

The inventory found three incompatible shapes for the same concept: RRDocumentPage uses fixed-position single fields per step name; MinorRRPage's version isn't even wired to state; BugFixRRPage's `StepList` — a genuine ordered array of free-text steps — is the only one that matches how "steps" should behave (add/remove/reorder). Adopting BugFixRRPage's shape as canonical for all three pages:

```sql
CREATE TABLE rr_steps (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id      UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  step_type  TEXT NOT NULL CHECK (step_type IN ('execution','rollback','sanity')),
  row_order  INT NOT NULL,
  step_text  TEXT NOT NULL
);
```

RRDocumentPage's non-array execution-step fields that aren't really "steps" in the repeatable sense (Pre Execution Steps, AD Group/User Information, Application/Hadoop-Admin/Database/Middleware Team Steps, Reprocessing Steps, Data Migration, Reprocess Failed Job) stay as narrative text in `rr_document_sections` (§2) — they're prose write-ups, not ordered lists, despite the "Steps" naming.

---

## 6. Attachments — needs real storage, not just a metadata table

Today's `UploadZone`/`ScreenshotCard` capture a filename string and nothing else — no bytes, no upload call. A metadata table alone doesn't fix that; it needs an actual storage target behind it. Proposed:

```sql
CREATE TABLE rr_attachments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id         UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  field_key     TEXT NOT NULL,     -- 'dfd-diagram' | 'test-screenshot-dev' | 'test-screenshot-overview' | ...
  file_name     TEXT NOT NULL,
  storage_path  TEXT NOT NULL,     -- path into a Unity Catalog Volume
  content_type  TEXT,
  size_bytes    BIGINT,
  uploaded_by   UUID NOT NULL REFERENCES users(id),
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**Open build item, not a schema question:** this requires wiring `UploadZone`/`ScreenshotCard` to an actual upload call against a Unity Catalog Volume (or equivalent object storage), which doesn't exist anywhere in the app today. Flagging so it isn't assumed solved by adding this table — it's new functionality, sized separately from "port the existing data."

---

## 7. What's unaffected by this document

The operational tables not covered by the form/document inventory — `rr_members`, `rr_approval_stages`, `chat_messages`, `notifications`, `saved_teams`/`saved_team_members`, the approval-workflow tables (`approval_requests`, `source_access_requests`, `impact_notifications`, `arb_meetings`, `owned_databases`, `source_approvals`, `arb_numbers`), and the AI agent's checkpoint/queue/rate-limit state — keep their current shape conceptually (real types, real FKs, UUIDs instead of app-generated string IDs) but aren't re-modeled here since they weren't part of "the data the user has to fill in." Worth a follow-up pass once this is settled.

`rr_members` and `tops_deployment_info` are the exceptions given DDL here — `rr_members` since §8
builds directly on it, `tops_deployment_info` since its `cr_number` needs a real uniqueness fix
(decided 2026-09-20, below):

```sql
-- Today's Delta table has no real PK at all — just an implicit (rr_id, role, email) natural
-- key, fine for Delta's append-then-DELETE-then-reinsert pattern but not for Postgres.
-- user_id is added (nullable) per §8 — NULL until a real account matches the email.
CREATE TABLE rr_members (
  id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id   UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('developer','lead','pdm')),
  email   TEXT NOT NULL,
  user_id UUID REFERENCES users(id)
);
CREATE INDEX idx_rr_members_rr_id  ON rr_members(rr_id);
CREATE INDEX idx_rr_members_user_id ON rr_members(user_id);

-- BCR codes cannot be reused — confirmed as an absolute, permanent rule (§3.2 of
-- RR_PROCESS_MAP.md), not just "no two currently-open RRs share one." Since
-- tops_deployment_info cascade-deletes with its RR, a UNIQUE constraint on that table alone
-- can't enforce "never," because the row disappears along with the RR. Ledger goes in its own
-- table instead, which never gets deleted:
CREATE TABLE bcr_codes (
  cr_number TEXT PRIMARY KEY,                             -- existing here IS "used, retired"
  rr_id     UUID REFERENCES rrs(id) ON DELETE SET NULL,    -- NOT CASCADE — deleting the RR
                                                            -- detaches the link, the code stays
  issued_by UUID REFERENCES users(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tops_deployment_info (
  rr_id                 UUID PRIMARY KEY REFERENCES rrs(id) ON DELETE CASCADE,
  cr_number             TEXT REFERENCES bcr_codes(cr_number),  -- must be issued via bcr_codes
                                                                 -- first; NULL = not assigned yet
                                                                 -- (never '' as a placeholder —
                                                                 -- today's insert pattern,
                                                                 -- server/routes/tops.ts:47,
                                                                 -- needs to change accordingly)
  cr_executor           TEXT,
  cr_presentation_date  TEXT,
  planned_deployment    TEXT
);
```

**`rr_approval_stages` also gets DDL here, because the RR Dashboard's Completion % (`rrs.completion`
today) is redefined against it — decided 2026-09-20.**

The Dashboard's Completion stat card isn't wired to anything real today: `rrs.completion` is a
plain stored `INT`, PATCHable directly like any other field (`server/routes/rrs.ts:199`) — it
shows whatever value was last written, not a measure of actual progress. (It also wasn't part of
this doc's §1 rewrite at all — `RRDashboardPage.tsx` fell outside the four-page inventory in §0,
which is why it got missed. Separately, the document page's own progress bar is hardcoded to
`35` — `RRDocumentFullPage.tsx:73` — not addressed here; that's a frontend placeholder, not a
schema question.)

**Resolved:** Completion % = the share of this RR's approval stages that are `approved`. It is
**computed, not stored** — `completion` is dropped as a writable column on `rrs` entirely, so
there's no risk of it drifting from the actual stage statuses the way today's manually-PATCHable
field can:

```sql
CREATE TABLE rr_approval_stages (
  rr_id      UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id   TEXT NOT NULL,      -- 'privacy' | 'rr-team' | 'tops'
  status     TEXT NOT NULL CHECK (status IN ('pending','reviewing','approved','revise')),
  seq        INT NOT NULL,       -- stage order — varies: RR Team→Privacy→TOPs (default, fixed
                                  -- 2026-09-20 — was Privacy→RR Team→TOPs, confirmed backwards
                                  -- against the real process, see note below), RR Team only
                                  -- (RR Form/Minor RR), or Privacy→TOPs→RR Team (Regularised by
                                  -- TOPs — a distinct business rule, unaffected by this fix)
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ,
  PRIMARY KEY (rr_id, stage_id)
);

-- Completion % for one RR:
SELECT rr_id,
       ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'approved') / COUNT(*)) AS completion_pct
FROM rr_approval_stages
WHERE rr_id = :rr_id
GROUP BY rr_id;
```

A 1-stage RR (RR Form / Minor RR's default `RR_DOCUMENT_STAGES`, RR Team only) goes straight from
0% to 100% on that single approval — it's a fraction of *that RR's own* stage count, not a fixed
denominator, so it stays correct whether the RR has 1 stage or 3.

**Stage order — resolved 2026-09-20, following the real process diagram.** `RR_PROCESS_MAP.md`
§6.2 flagged that the code (`DEFAULT_STAGES = ["privacy","rr-team","tops"]`,
`server/routes/rrs.ts:32`) and `SOLUTIONS_DESIGN.md` both open every RR with Privacy as the active
stage — the opposite of the diagram, which has RR Team review the document first and only then
ping Privacy (steps 6→8→9). Confirmed: **the diagram is the source of truth. Default order is
`rr-team → privacy → tops`.** Concrete follow-on work, not a schema question by itself:

- `DEFAULT_STAGES` in `server/routes/rrs.ts` needs to become `["rr-team", "privacy", "tops"]`.
- Every already-seeded demo RR (`RR-2026-301` … `306`) was created under the old order and has
  Privacy sitting `reviewing` from stage 0 — a data-migration concern once this schema is live,
  not just a code one-liner.
- The "Regularised by TOPs" order (`Privacy → TOPs → RR Team`) is a separate, deliberate business
  rule for that specific case and is **not** affected by this fix — only the default 3-stage order
  changes.

---

## 8. Access control — RR membership grants view/edit

**Decided 2026-09-20.** Today, `GET /rrs` and `GET /rrs/:id` apply no scoping at all — every
authenticated user, any role, can view every RR (`server/routes/rrs.ts:122-133`), and
`canModifyRR()` (`server/routes/rrs.ts:36-38`) only grants edit to `admin`/`rr-manager`/`rr-team`
or an exact match on `created_by`. Being listed as a Developer/Lead/PDM team member on an RR
(`rr_members`, §7) currently grants **no** access at all — it's a display-only list. The Team
Members panel's "Share Access" button (`RRDashboardPage.tsx`) is pure UI: it shows a canned
"invitations sent" message with no backend call behind it.

**Resolved:** membership becomes real access control. A user listed in `rr_members` for an RR
gets view + edit on that RR, same as the creator.

This surfaces a blocking prerequisite the current schema doesn't have: **`users` has no `email`
column today** (`id`, `username`, `role`, `name`, `password` only — `server/db/client.ts:120-126`)
and the 7 demo accounts are shared per-role logins (`developer`/`pdm`/…), not one account per
person. `rr_members.email` is presently just a free-text string with no relationship to any real
account. Matching a member to "does this grant *this* logged-in user access" requires a real
`users.email`, populated as the app moves off shared demo logins to real per-person accounts —
tracked here as a dependency, not solved by this section alone.

```sql
-- users gains a real email column (§1 already assumes real per-person accounts elsewhere;
-- this is the piece that was still missing)
ALTER TABLE users ADD COLUMN email TEXT UNIQUE;
```

`rr_members.user_id` (§7's DDL) is the resolved half of this — populated by matching `email` to
`users.email` at write time (via Share Access) or backfilled once a matching account is created.
NULL `user_id` means **"invite pending"**: no account matches that email yet, so it grants no
access and gets no notification — but it isn't silent. `user_id IS NULL` is a real state the app
surfaces on the Team Members panel (an "Invite Pending" badge next to that row), not left to
look identical to an active member. Access activates automatically the moment a real account
with that email is created — no separate "accept invite" step, no auto-provisioning of an
account on the app's own initiative.

Authorization becomes:

```sql
-- Can view/edit rrs.id = :rr_id ?
SELECT 1 FROM rrs r
WHERE r.id = :rr_id
  AND (
    :role IN ('admin','rr-manager','rr-team')
    OR r.created_by = :user_id
    OR EXISTS (SELECT 1 FROM rr_members m WHERE m.rr_id = r.id AND m.user_id = :user_id)
  );
```

**"Share Access" becomes a real action**, not a UI mock: it writes/confirms the target emails
into `rr_members` (resolving `user_id` where an account matches) and inserts one row per
*resolved* user into `notifications` targeted at that individual — which requires `notifications`
to grow a per-user target alongside its existing `target_role` broadcast mode:

```sql
ALTER TABLE notifications ADD COLUMN recipient_user_id UUID REFERENCES users(id);
```

This is consistent with `UNITY_CATALOG_ENFORCEMENT.md` already anticipating a
`notifications.recipient` column tagged `employee_pii` — that governance doc was written ahead
of this column actually existing in the operational schema; this section is what makes it real.
An email listed in `rr_members` with no matching `users.email` yet stays a pending invite: no
notification is sent (there's no account to notify) and no access is granted until that person's
real account exists and gets matched.

---

## 9. RR summary + sign-off gate

Before an RR's content is searchable, a short summary is generated and must be explicitly approved by the RR's own creator — a lightweight, fast-to-review gate distinct from the RR's own multi-stage approval chain (Privacy → RR Team → TOPs), which governs *release*, not *searchability*.

```sql
CREATE TABLE rr_summaries (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id               UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  version             INT NOT NULL,              -- increments on regeneration
  summary_text        TEXT NOT NULL,
  source_content_hash TEXT NOT NULL,             -- hash of the RR fields the summary was generated from
  generated_by        TEXT NOT NULL,             -- model/agent version, e.g. 'rr-summarizer-v1'
  generated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  status              TEXT NOT NULL DEFAULT 'pending_signoff'
                        CHECK (status IN ('pending_signoff','approved','rejected','stale')),
  signed_off_by       UUID REFERENCES users(id),  -- app layer enforces signed_off_by = rrs.created_by, same
                                                    -- ownership-check pattern as C-1's canModifyRR fix
  signed_off_at       TIMESTAMPTZ,
  rejection_reason    TEXT,
  UNIQUE (rr_id, version)
);
```

**Staleness:** if the RR's content changes after a summary is approved, a background check compares the current content's hash against `source_content_hash`. A mismatch flips `status` to `'stale'` — never silently re-indexes an outdated summary. Regeneration creates a new `version` row and resets the sign-off gate; the previous approved version stays in the table (and in the index, per §10) until the new one is signed off, so search isn't left empty mid-review.

---

## 10. Indexable content — summaries and full document content, unified

Search is meant to cover both the short signed-off summary *and* the full normalized RR document (§2–§5) — but those two content types can't share one eligibility rule, because only the summary has an explicit sign-off step. Reconciling that:

- **Summary content** becomes eligible once its `rr_summaries` row reaches `status = 'approved'` — gated by the creator's sign-off (§9).
- **Full document content** (the free text in `rr_document_sections` and the structured rows in the §4 child tables) becomes eligible once the RR's *own* approval chain completes (`rr_approval_stages` shows every stage `approved`) — it inherits the review the content already goes through via Privacy/RR Team/TOPs, rather than bolting on a second, redundant sign-off for the same content. **Confirmed** — no separate sign-off is added for document content; the existing three-team approval chain is the gate.

Both feed one content table, so the search agent (§11) queries a single surface regardless of which of the two eligibility rules a given chunk satisfied:

```sql
CREATE TABLE rr_index_content (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id             UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  content_type      TEXT NOT NULL CHECK (content_type IN ('summary','document_section','table_rows')),
  source_ref        TEXT NOT NULL,     -- rr_summaries.id, or a rr_document_sections.field_key, or a §4 table name
  chunk_text        TEXT NOT NULL,     -- the actual text handed to the embedding step
  eligible_at       TIMESTAMPTZ,       -- summary: rr_summaries.signed_off_at; document content: rr_approval_stages completion time
  indexed_at        TIMESTAMPTZ,       -- set once the Gold-layer sync job actually pushes it to Vector Search
  embedding_version TEXT,
  data_domain       TEXT NOT NULL      -- governs filters_json scoping at retrieval — see §11
);

CREATE INDEX idx_rr_index_content_rr_id ON rr_index_content(rr_id);
CREATE INDEX idx_rr_index_content_eligible ON rr_index_content(eligible_at) WHERE indexed_at IS NULL;
```

The sync job only ever reads rows where `eligible_at IS NOT NULL AND indexed_at IS NULL` — same pattern as §9's gate, just applied per-chunk instead of per-summary.

---

## 11. Search agent — multi-turn, intent- and scope-aware

Modeled as a conversation, not a single query-response pair, mirroring the thread/checkpoint shape already planned for the RR-drafting agent (`agent_turns` queue, `langgraph_checkpoints`) rather than inventing a different pattern for a second agent.

```sql
CREATE TABLE rr_search_threads (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_by        UUID NOT NULL REFERENCES users(id),
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_activity_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rr_search_turns (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id                   UUID NOT NULL REFERENCES rr_search_threads(id) ON DELETE CASCADE,
  turn_order                  INT NOT NULL,
  speaker                     TEXT NOT NULL CHECK (speaker IN ('user','agent')),
  raw_text                    TEXT NOT NULL,       -- the user's message, or the agent's clarifying question/answer

  -- set only on 'agent' turns that ran interpretation
  interpreted_intent          TEXT,      -- e.g. 'find_similar' | 'find_by_team' | 'find_by_topic' | 'find_by_date_range'
  extracted_scope             JSONB,     -- the agent's best-guess filters from the conversation so far: {team, rr_type, date_from, date_to, keywords}
  applied_governance_filter   JSONB,     -- what was ACTUALLY sent to Vector Search's filters_json —
                                          -- extracted_scope intersected with thread.started_by's permitted data domains,
                                          -- never extracted_scope alone (same lesson as C-2: never trust the inferred/claimed
                                          -- value where a verified one is required)
  model_used                  TEXT,
  latency_ms                  INT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rr_search_results (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  turn_id               UUID NOT NULL REFERENCES rr_search_turns(id) ON DELETE CASCADE,
  rr_index_content_id   UUID NOT NULL REFERENCES rr_index_content(id),
  rank                  INT NOT NULL,
  similarity_score      NUMERIC,
  clicked               BOOLEAN DEFAULT FALSE,
  clicked_at            TIMESTAMPTZ
);
```

**Why `extracted_scope` and `applied_governance_filter` are separate columns, every turn, not just once per thread:** the agent's guess at what the user wants can change turn over turn as it asks clarifying questions ("all-time or this quarter?"), but what the *caller* is permitted to see is fixed for the whole thread — recomputing `applied_governance_filter` from `thread.started_by` on every turn (rather than trusting anything carried over from an earlier turn or from the agent's own running state) keeps a multi-turn conversation from becoming a place where a permission check gets skipped after the first turn.

---

## 12. Decisions record

All twelve items below were open questions as of the previous draft. Resolved on 2026-09-18; kept here as a record of what was decided and why, not as a live question list.

1. **`display_id` generation — sequence-per-year** (`RR-2026-0001, 0002, ...`), backed by a real Postgres sequence, not `Math.random() * 900`. Keeps the existing human-facing format (`RR-2026-306`) people already use in conversation and in the seed data; a global sequence would break the "resets each year" convention, and dropping the display id entirely was rejected as worse UX for a workflow tool referenced by name in meetings. This is the concrete fix for H-7. **Timing revised in §15** (2026-09-20): minted once a release-form completeness gate passes, not at row-creation time as originally written here.
2. **Attachment storage target — Unity Catalog Volumes.** Consistent with UC already being the governance spine for everything else in this architecture; governed the same way as tables, no separate bucket/IAM policy to stand up. (The upload-wiring itself — `UploadZone`/`ScreenshotCard` currently capture a filename only — is still new work, unaffected by this choice.)
3. **`rr_document_sections` stays the shared EAV-style table**, not three per-RR-type typed tables. Confirmed as the intended tradeoff: avoids ~40 mostly-null columns given how type-specific most document fields are; the query-ergonomics cost (no single-row read for "everything about this RR's document") was accepted knowingly, not by default.
4. **Document-content eligibility (§10) — confirmed.** Full document content inherits eligibility from the RR's existing Privacy → RR Team → TOPs approval chain; no second, separate sign-off is added on top of §9's summary sign-off.
5. **Chunking strategy for `rr_index_content` — deferred.** Depends on the embedding model, which hasn't been chosen yet. Revisit once that's picked; not a blocker for the rest of this schema.
6. **Search agent hosting — the same service as the RR-drafting agent**, a second LangGraph graph rather than a separate service, sharing the Lakebase-backed queue/checkpoint infrastructure. Avoids repeating the M-6 "two drifting services" mistake this migration is already fixing elsewhere.
7. **Connection strategy — resolved by declaring Databricks Apps the sole deploy target, Vercel dropped.** This directly resolves M-6 (previously the open finding that two deploy targets existed with no declared primary). One connection strategy follows from it: pooled PG Wire via PgBouncer, no need for a parallel Data API path. Databricks Apps is also the target built for OBO auth (`x-forwarded-access-token`), which the whole governance/authorization design in this doc depends on — Vercel would have needed a separate identity-forwarding mechanism built from scratch. **Follow-on cleanup implied, not yet done:** `vercel.ts`, `vercel.json`, and `api/handler.mjs` become dead weight once this is acted on — tracked here, not removed by this doc alone.
8. **PITR retention window — 3–5 days default** (start at 4), with `rr_search_turns` and `chat_messages` specifically in scope for a tighter policy given they're the highest-churn tables in the design. Follows Databricks' own default guidance directly.
9. **No pgvector — Vector Search only.** `rr_search_turns` already stores full turn history relationally, which covers the "agent memory" use case pgvector would otherwise address; adding a second vector-store type wasn't justified by a need the design doesn't already meet. Reversible later if that changes.
10. **CI/CD branching strategy — deferred**, not a schema decision. Ephemeral per-PR Lakebase branches are a Phase 2 (CI-gating) build item per FINAL_REVIEW.md's own ordering, not something this doc needs to resolve.

---

## 13. Lakebase substrate-specific design notes

Concrete implications for this schema from Databricks' own Lakebase architecture guidance (disaggregated compute/storage, copy-on-write, LFC caching) — distinct from the application-data modeling decisions in §1–§11, but binding on how those tables actually get built.

**Indexing — action item, not a decision.** Only `rrs` and `rr_index_content` have indexes defined anywhere in this doc. Every one of the ~26 child tables in §4 needs at minimum an index on its `rr_id` foreign key before this goes to real DDL — "index-only scans" are described as the architectural baseline for this substrate, not an optimization to add later. (Decisions record item #11.)

**`rr_index_content.chunk_text` — action item, not a decision: move it to a secondary table.** It's the one column in this schema that looks like the "toast" anti-pattern the guidance warns about directly: potentially large text, sitting in the same table as the columns everything else filters and indexes on (`rr_id`, `content_type`, `eligible_at`, `indexed_at`). The fix is a secondary table sharing the same primary key. (Decisions record item #12.)

**Partitioning wasn't designed for any table, and this substrate treats that as required, not optional**, for TTL/retention on high-churn tables — specifically `rr_search_turns`, `chat_messages`, and `rr_index_content`. This is the concrete mechanism behind the resolved PITR window (§12 item #8, 3–5 days): partitioning by time is what makes a retention policy actually cheap to enforce (atomic swap of an expired partition) rather than a slow row-by-row delete.

**Connection strategy is resolved (§12 item #7): pooled PG Wire via PgBouncer, on Databricks Apps only.** Long-running threads still need app-side pooling that specifically accounts for OAuth token lifetime, not just generic pooling — `rr_search_threads` (§11) and the RR-drafting agent's sessions are both explicitly long-lived/multi-turn, and a thread that outlives its token needs a defined refresh path, or the agent silently loses the ability to act as the user mid-conversation. Dropping Vercel removes the need for a second, Data-API-based connection path — one substrate, one connection strategy.

**Object ownership: a service principal, not a human account or the app's own login — settled, not open.** Every table in this schema should be owned by a fixed service principal (e.g. `svc-rr-portal-lakebase`), never an individual's account. This is a different layer from the row-level authorization already designed throughout §1–§11 (`canModifyRR`-style ownership checks, `rr_summaries.signed_off_by`, `rr_search_turns.applied_governance_filter`) — those still run per-query against the *caller's* verified OBO identity. The service principal owns the objects; individual users' identities still govern what each query can see and do. Making a human account the object owner instead reproduces exactly the "orphaned object" failure the Databricks guidance warns about — the tables become ownerless the day that person leaves.

**Scale-to-zero is ON by default for the `production` branch, 24-hour inactivity timeout — new open item, not yet decided.** Confirmed directly from Microsoft's own Lakebase get-started guide, not inferred. Everything in this schema has assumed an always-on operational tier — the entire case for Lakebase over the current Delta-over-REST setup rests on fixing cold-start/latency problems (H-2, H-3). Left at its default, the actual production database would cold-start after a day of inactivity, reintroducing a version of the same problem this migration exists to remove. This needs an explicit decision — disable scale-to-zero on `production` (likely paired with enabling HA, which the earlier cheat sheet notes automatically disables scale-to-zero anyway) — not an inherited default.

---

## 14. RR lifecycle — status derived from stage data, every transition logged

**Decided 2026-09-20.** Per the RR Automation Solutions Design Document (§2.4–§2.5): before this
system, no tool tracked the RR's own status end to end. Azure DevOps tracks the underlying work
item, not the release request; DataKatalogam is touched twice by hand (ARB/use-case linkage
before the document is assembled, deployment + entity linking after) with nothing systematic in
between. The named pain point: *"Nothing tracked how long a task had been sitting in a given
stage"* — no queryable status, no attributed transition history. §2.7's own success criterion is
*"every RR has one authoritative status queryable at any time."*

The fix: status is never independently typed in — it's always **derived from `rr_approval_stages`
(§7)**, and every stage change is permanently logged rather than overwriting the previous value.

```sql
-- Append-only — replaces rr_approval_stages.updated_by/updated_at only ever holding the
-- *latest* change. Every pending→reviewing→approved (or →revise) move gets its own row.
CREATE TABLE rr_stage_transitions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id    TEXT NOT NULL,       -- 'privacy' | 'rr-team' | 'tops'
  from_status TEXT,                -- NULL on a stage's first transition (initialized to 'pending')
  to_status   TEXT NOT NULL CHECK (to_status IN ('pending','reviewing','approved','revise')),
  detail      TEXT,                -- e.g. revision notes / rejection reason
  actor_id    UUID REFERENCES users(id),  -- NULL = system-triggered (e.g. §18's on-hold restart),
                                            -- not a person; nullable as of §18, was NOT NULL before
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rr_stage_transitions_rr_id ON rr_stage_transitions(rr_id);

-- One row per RR — the fast-read snapshot every dashboard/list view queries, refreshed
-- whenever a row lands in rr_stage_transitions above. Not independently writable.
CREATE TABLE rr_current_state (
  rr_id      UUID PRIMARY KEY REFERENCES rrs(id) ON DELETE CASCADE,
  state      TEXT NOT NULL CHECK (state IN (
               'draft','pending','in_progress','completed',
               'live','in_deployment_followup','closed',
               'rejected','retired'
             )),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Derivation rule (the only source `state` above is ever set from) — spans the RR's ENTIRE
-- life, not just the approval phase (widened 2026-09-20, see note below and §16):
--   no rr_approval_stages rows yet (gate not passed, §15) -> 'draft'
--   stages exist, all still 'pending'                     -> 'pending'
--   any stage 'revise'                                     -> 'rejected'
--   stages in progress, none of the below yet apply        -> 'in_progress'
--   all stages 'approved', no rr_live_tracker row yet      -> 'completed'
--   rr_live_tracker.status = 'live', no deployment stage started -> 'live'
--   rr_live_tracker.status = 'live', a deployment stage is in_progress/done -> 'in_deployment_followup'
--   rr_deployment_stages 'close' = 'done'                  -> 'closed'
--   rr_live_tracker.status IN ('retired','rolled_back')    -> 'retired'
```

**Widened 2026-09-20**, once §16 (post-deployment tracking) existed to widen it *into*. Before
§16, this table only knew about the 3 approval stages — the moment an RR hit `'completed'`, it
had nothing further to say, and "is this RR live, mid-hand-off, or closed" required checking
`rr_live_tracker` and `rr_deployment_stages` separately. That defeated the table's own purpose:
one authoritative answer to "what's the status of *any* RR right now," across its whole life —
not just the part before approval finishes. The underlying facts still live in their own tables
(`rr_approval_stages`, `rr_live_tracker`, `rr_deployment_stages`) exactly as designed in §7/§16;
this table is now derived from all three together, not `rr_approval_stages` alone.

**`'draft'` is new versus the original cut of this table** — added once §15's release-form gate
meant an RR can now exist with no `rr_approval_stages` rows at all (today, `initStages()` runs
immediately in `POST /rrs`, so this state was previously unreachable).

Matches the real vocabulary already in use across `RRDashboardPage.tsx`, `RRTeamManagerPage.tsx`,
`RRDevTeamPage.tsx`, and `RRTeamPage.tsx` (`"In Progress" | "Pending" | "Completed" | "Rejected"
| "Unassigned"`), with one deliberate change: **`"Unassigned"` is dropped from the stored enum.**
Today it's set in the same mutation call as `rr_team_member` (`RRTeamManagerPage.tsx:355`) — it's
a fact about assignment, not approval state, and storing it as a fifth state value would
reintroduce the exact two-places-one-truth risk §7's completion-% rework already eliminated for
a different field. It stays a UI-only badge: `rr_team_member IS NULL`, checked directly against
`rrs`, no new column.

`rrs.status` (kept per the earlier call to retain it alongside a structured table) becomes a
denormalized copy of `rr_current_state.state`, written by the same function that inserts into
`rr_stage_transitions` — never an independently-PATCHable field the way `server/routes/rrs.ts:199`
allows today.

This also directly answers the RACI table's shared rr-team/rr-manager authority on the rr-team
stage transition (both marked R/A) — worth confirming `STAGE_ROLE_PERMISSIONS` (ERD, Authorization
group) actually encodes both roles against `stage_id = 'rr-team'`, not just one.

---

## 15. Release-form gate — `display_id` is earned, not automatic

**Decided 2026-09-20**, from `RR_PROCESS_MAP.md`'s reading of the published process diagram.
Today, `generateRRId()` runs the instant `POST /rrs` is called (`server/routes/rrs.ts:149`) —
which in practice means the instant someone clicks "Save RR" on a brand-new draft. A blank title
defaulting to "Untitled RR" is enough; nothing is checked first.

The diagram's real process is stricter: step 4, **"Release Form OK?"** — owned by the RR Team —
gates step 4b, **"Generate RR number."** Failing the gate bounces back to the developer with a
comment, same failure shape as the diagram's other three gates (§3.1 of `RR_PROCESS_MAP.md`). The
number is earned by passing a completeness check, not handed out on save.

**What "OK" means, concretely** — mapped from the RR Form's own fields (§6.1 of
`RR_PROCESS_MAP.md` already confirms RRFormPage's 7 tabs are the same fields as the diagram's
31-field work item), specifically the ones already known to be required but currently only
checked client-side, never server-side (§6.5 flagged these as gaps independent of this section):

```sql
-- Not a table — the gate is a server-side check run once, at first submission. Conceptually:
--   title IS NOT NULL AND title <> ''
--   AND EXISTS (SELECT 1 FROM rr_use_cases WHERE rr_id = :id)              -- >= 1 use case
--   AND EXISTS (SELECT 1 FROM rr_members WHERE rr_id = :id AND role = 'developer')
--   AND EXISTS (SELECT 1 FROM rr_members WHERE rr_id = :id AND role = 'lead')
--   AND EXISTS (SELECT 1 FROM rr_members WHERE rr_id = :id AND role = 'pdm')
--   AND deployment_type IS NOT NULL
--   AND (deployment_type NOT IN ('hybrid','manual') OR deployment_reasoning IS NOT NULL)
--   AND business_vertical IS NOT NULL AND platform IS NOT NULL AND eta IS NOT NULL
```

This list is a proposed mapping, not something the diagram itself enumerates field-by-field —
worth a sanity check against the real RR Team before it's final.

**On pass:** mint `display_id` from the sequence (§12 decision #1), then call `initStages()` —
so approval-stage rows, and therefore any `rr_current_state` beyond `'draft'` (§14), don't exist
until this point either. This matches the diagram's order: numbering (4b) happens before document
creation (5), which happens before document review (6) and the privacy ping (8) — all of which
are what `rr_approval_stages` represents. **On fail:** no `display_id`, no stages, state stays
`'draft'`; the missing fields are returned so the UI can point at exactly what's incomplete,
mirroring the gate's "comment & request dev fix" failure path rather than a generic rejection.

---

## 16. Post-deployment phase — live tracking + the DataKatalogam hand-off, modeled for real

**Decided 2026-09-20.** Confirmed against the actual code (not just the process-map doc): this
phase doesn't exist anywhere today, not even partially. `tops_deployment_info` is pre-deployment
planning only; "Rollback Steps" is prose a developer writes as a plan, never a record that a
rollback happened; `ReleasePipelinePage.tsx`'s "Deployed" badge is a guess
(`r.status === "Completed" ? "Deployed" : "Not Started"`), not a real event. Nothing tracks
entity linking, the data-dictionary hand-off, or validation at all. This section builds all of it
from scratch, per §3/§5 of the process map (steps 12–14).

**New 8th role: `data-engineer`.** Step 13a's owner has no counterpart in the portal's existing
seven roles (developer/pdm/rr-manager/rr-team/privacy/tops/admin) — confirmed via
`RR_PROCESS_MAP.md` §6.6. This is bigger than a schema change: it also needs a new value in
`middleware/auth.ts`'s `STAGE_ROLES`/`JWTPayload.role`, a new sidebar scope, and a new demo login
— flagged here so it isn't treated as schema-only work.

**Step 13/13-i ("Deployed") is not its own stage** — it's exactly the fact `rr_live_tracker`
already exists to hold, so it isn't duplicated as a stage too:

```sql
CREATE TABLE rr_live_tracker (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id        UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('live','retired','rolled_back')),
  went_live_at TIMESTAMPTZ,   -- set only by an explicit tops/rr-manager "mark as deployed"
                              -- action (steps 13/13-i) — never inferred from stage approval
  retired_at   TIMESTAMPTZ
);
CREATE INDEX idx_rr_live_tracker_rr_id  ON rr_live_tracker(rr_id);
CREATE INDEX idx_rr_live_tracker_status ON rr_live_tracker(status);
-- A row is only ever created once rr_current_state.state = 'completed' (§14) — enforced
-- app-layer, same way §15's gate is app-layer rather than a cross-table DB constraint.
```

**Steps 13-ii through 14 — the real DataKatalogam hand-off**, same stage+transitions-log shape
as the approval gates (§7/§14), because structurally it's the same kind of thing: a fixed-order
sequence, each step owned by a role. Renamed `data_dictionary` → `catalog_data_dictionary` to
avoid colliding with the unrelated `rr_data_dictionary_rows` (§4) — that table is the developer's
own document field (a table's columns/types), not DataKatalogam's post-deploy catalog entry;
same English phrase, unrelated concepts, worth keeping visibly distinct in the schema itself:

```sql
CREATE TABLE rr_deployment_stages (
  rr_id      UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id   TEXT NOT NULL CHECK (stage_id IN (
               'pipeline_verification','entity_linking','catalog_data_dictionary',
               'validation','close'
             )),
  status     TEXT NOT NULL CHECK (status IN ('pending','in_progress','done')),
  seq        INT NOT NULL,      -- fixed order, 0..4, per the diagram
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ,
  PRIMARY KEY (rr_id, stage_id)
);
CREATE INDEX idx_rr_deployment_stages_rr_id ON rr_deployment_stages(rr_id);

CREATE TABLE rr_deployment_transitions (   -- same audit-log pattern as rr_stage_transitions (§14)
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id    TEXT NOT NULL,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  detail      TEXT,
  actor_id    UUID NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rr_deployment_transitions_rr_id ON rr_deployment_transitions(rr_id);

-- rr_deployment_stages rows only get created once rr_live_tracker.went_live_at is set —
-- this phase starts at "actually deployed," not at TOPs approval.
```

**Stage ownership** — this is what finally gives `STAGE_ROLE_PERMISSIONS` (ERD, still not given
DDL until now) something concrete to hold, across both the approval gates and this new phase:

```sql
CREATE TABLE stage_role_permissions (
  stage_id TEXT NOT NULL,   -- 'privacy' | 'rr-team' | 'tops'
                             -- | 'pipeline_verification' | 'entity_linking'
                             -- | 'catalog_data_dictionary' | 'validation' | 'close'
  role     TEXT NOT NULL,   -- 'developer' | 'pdm' | 'rr-manager' | 'rr-team' | 'privacy'
                             -- | 'tops' | 'admin' | 'data-engineer'
  PRIMARY KEY (stage_id, role)
);

INSERT INTO stage_role_permissions (stage_id, role) VALUES
  ('privacy', 'privacy'), ('privacy', 'admin'),
  ('rr-team', 'rr-team'), ('rr-team', 'rr-manager'), ('rr-team', 'admin'),  -- shared, per RACI (§14)
  ('tops', 'tops'), ('tops', 'admin'),
  ('pipeline_verification', 'rr-team'), ('pipeline_verification', 'admin'),
  ('entity_linking', 'data-engineer'), ('entity_linking', 'admin'),
  ('catalog_data_dictionary', 'pdm'), ('catalog_data_dictionary', 'admin'),
  ('validation', 'rr-team'), ('validation', 'admin'),
  ('close', 'rr-team'), ('close', 'admin');
-- admin holds every stage unconditionally, matching its existing "system-wide override" role
-- (Stakeholders & Personas table) rather than a special-cased bypass in application code.
```

---

## 17. Per-team overview — one query shape for every role, not one table per team

**Decided 2026-09-20.** "What's currently waiting on Privacy?" and the same question for every
other team turn out to be the *same* query, because `stage_role_permissions` (§16) already
encodes exactly which role owns which stage — across both the approval gates (§7) and the
deployment phase (§16). No per-team table needed; just a view that puts the two stage tables in
one shape:

```sql
CREATE VIEW rr_stage_queue AS
  SELECT rr_id, stage_id, status FROM rr_approval_stages
  UNION ALL
  SELECT rr_id, stage_id, status FROM rr_deployment_stages;
```

**"What's left for me" — identical query for privacy / tops / rr-team / pdm / data-engineer /
admin, parameterized only by role:**

```sql
SELECT r.display_id, r.title, q.stage_id, q.status
FROM rr_stage_queue q
JOIN stage_role_permissions p ON p.stage_id = q.stage_id AND p.role = :my_role
JOIN rrs r ON r.id = q.rr_id
WHERE q.status NOT IN ('approved', 'done');   -- "not yet handled by me"
```

`rr-team` gets both halves of its work for free from this one query — its approval-gate queue
*and* its `pipeline_verification`/`validation`/`close` deployment-stage queue — because
`stage_role_permissions` already lists `rr-team` against both. Adding a stage or a role later
needs no new query, only new rows in `stage_role_permissions`.

**Developer is the one role this doesn't fit** — they own no stage; they're who things get
bounced back *to*. Their queue reads `rr_stage_transitions` (§14) instead: RRs where their most
recent transition on some stage was `revise`, and no re-submission has happened since —

```sql
SELECT DISTINCT r.display_id, r.title
FROM rrs r
JOIN rr_stage_transitions t ON t.rr_id = r.id
WHERE t.to_status = 'revise' AND r.created_by = :my_user_id
  AND NOT EXISTS (
    SELECT 1 FROM rr_stage_transitions t2
    WHERE t2.rr_id = r.id AND t2.stage_id = t.stage_id AND t2.created_at > t.created_at
  );
```

---

## 18. On-hold tracking + the 1-month auto-restart

**Decided 2026-09-20**, per `RR_PROCESS_MAP.md` §3.2: while the document is being drafted (step
5), a delay sets status to "On Hold"; a delay past one month **restarts the entire process** —
confirmed as: same RR, same `display_id`, its approval stages reset back to the beginning, as if
freshly submitted.

**On hold is a pause, not a new lifecycle state** — the RR is still whatever `rr_current_state`
(§14) already says it is (usually `pending` or `in_progress`), just stalled. Spending one of that
enum's slots on it would lose track of what it was paused *from* the moment it resumes, so it's a
timestamp instead:

```sql
ALTER TABLE rr_current_state ADD COLUMN on_hold_since TIMESTAMPTZ;
-- NULL normally. Set when a delay is flagged; cleared back to NULL on resume. `state` itself
-- doesn't change while this is set.
```

**The restart, once `on_hold_since` has been set for over a month** — a scheduled check
(Lakeflow job, matching the pattern already used for the data-classification gap-detector,
`UNITY_CATALOG_ENFORCEMENT.md` §4.3), not something a person has to remember to trigger, since
"the only escalation path was manual and undocumented" is the exact pain point (§2.4) this whole
redesign exists to remove:

```sql
-- Conceptually, for every RR where on_hold_since < now() - interval '1 month':
--   1. Reset rr_approval_stages back to the same initial shape initStages() creates on first
--      submission — seq 0 -> 'reviewing', every other stage -> 'pending'.
--   2. Log each changed stage into rr_stage_transitions, actor_id = NULL (system-triggered,
--      not a person — see the nullable actor_id note on that table, §14).
--   3. Clear on_hold_since back to NULL.
-- rr_current_state.state then falls out of the normal derivation rule (§14) automatically —
-- no separate write needed, same as every other state change.
```

Not covered here, and worth deciding separately: **who can set `on_hold_since` in the first
place, and is the delay threshold that triggers it configurable, or always the same for every RR
type?** The diagram only says "any delay" without defining the threshold that counts as one.

**Terminology: "schema" means something different under real Lakebase than it does today.** `client.ts`'s `SCHEMA` env var refers to a Delta **catalog → schema → table** hierarchy. Lakebase is real Postgres: **database → schema → table**, with a project's default database named `databricks_postgres` and `public` as Postgres's own default schema. Every reference to "schema" in this doc through §1–§13 has been informal about which layer it means — worth being precise once real DDL gets written: this schema's ~30 tables most likely land in a dedicated Postgres schema (e.g. `rr_portal`) inside that project's database, not literally inside `public` or inside `databricks_postgres` treated as a schema name.
