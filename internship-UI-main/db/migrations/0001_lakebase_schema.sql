-- ============================================================================
-- RR Portal — Lakebase (Postgres) initial schema
-- Generated from docs/LAKEBASE_SCHEMA.md §1–§18, in final (post-edit) form.
-- Run once, in order, against a fresh Lakebase database instance.
--
-- NOT included here (out of scope per LAKEBASE_SCHEMA.md §7 — these tables were
-- explicitly deferred, "keep current shape conceptually... follow-up pass once
-- this is settled"): chat_messages, saved_teams, saved_team_members,
-- approval_requests, source_access_requests, impact_notifications, arb_meetings,
-- owned_databases, arb_numbers, source_approvals (dead table, drop entirely).
-- These need their own DDL pass before the full app can run against Lakebase.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- harmless if gen_random_uuid() is already built in

CREATE SCHEMA IF NOT EXISTS rr_portal;
SET search_path TO rr_portal;

-- ============================================================================
-- §Identity — users (consolidated: base columns + §8's email addition,
-- + data-engineer as the 8th role per §16)
-- ============================================================================

CREATE TABLE users (
  id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL UNIQUE,
  role     TEXT NOT NULL CHECK (role IN (
             'developer','pdm','rr-manager','rr-team','privacy','tops','admin','data-engineer'
           )),
  name     TEXT NOT NULL,
  password TEXT NOT NULL,
  email    TEXT UNIQUE          -- §8: needed for rr_members-based access control
);

-- ============================================================================
-- §1 — Core rrs table
-- ============================================================================

CREATE TABLE rrs (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_id            TEXT UNIQUE,            -- NULL until §15's release-form gate passes
  title                 TEXT NOT NULL,
  rr_type               TEXT NOT NULL CHECK (rr_type IN ('normal','minor','bug-fix')),
  status                TEXT NOT NULL,          -- denormalized copy of rr_current_state.state (§14)
  area_path             TEXT,                   -- nullable: a draft (§15, pre-gate) can exist
  iteration             TEXT,                   -- with just a title, before these are filled in

  user_story_id         TEXT,
  feature_id            TEXT,
  task_id               TEXT,
  arb_number            TEXT,

  deployment_type       TEXT CHECK (deployment_type IN ('automated','hybrid','manual')),
  deployment_reasoning  TEXT,

  business_vertical       TEXT CHECK (business_vertical IN ('retail','corporate','institutional','wealth','insurance','other')),
  business_vertical_other TEXT,
  platform                TEXT CHECK (platform IN ('web','mobile','api','backend','infrastructure','other')),
  platform_other           TEXT,

  eta                      DATE,
  eta_change_reason        TEXT,
  est_dev_effort_hours     NUMERIC,
  est_release_effort_hours NUMERIC,
  actual_dev_effort_hours     NUMERIC,
  actual_release_effort_hours NUMERIC,
  original_estimate_hours NUMERIC,
  remaining_hours          NUMERIC,
  completed_hours          NUMERIC,
  completion_pct           INT,

  parent_rr_id             UUID REFERENCES rrs(id) ON DELETE SET NULL,
  parent_business_use_case TEXT,

  regularised_by_tops      BOOLEAN NOT NULL DEFAULT FALSE,
  tops_reasoning           TEXT,

  infosec_approval         TEXT NOT NULL DEFAULT 'pending' CHECK (infosec_approval IN ('approved','pending','not_required')),

  created_by       UUID NOT NULL REFERENCES users(id),
  rr_team_member   UUID REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_edited_by   UUID REFERENCES users(id),
  last_edited_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_rrs_created_by ON rrs(created_by);
CREATE INDEX idx_rrs_status ON rrs(status);
CREATE INDEX idx_rrs_parent_rr_id ON rrs(parent_rr_id);

-- ============================================================================
-- §2 — Document section content (EAV)
-- ============================================================================

CREATE TABLE rr_document_sections (
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  section     TEXT NOT NULL,
  field_key   TEXT NOT NULL,
  value       TEXT NOT NULL,
  updated_by  UUID NOT NULL REFERENCES users(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (rr_id, field_key)
);

-- ============================================================================
-- §3 — Repeatable list fields
-- ============================================================================

CREATE TABLE rr_use_cases (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  row_order   INT NOT NULL,
  description TEXT NOT NULL
);
CREATE INDEX idx_rr_use_cases_rr_id ON rr_use_cases(rr_id);

CREATE TABLE rr_related_links (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id     UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  row_order INT NOT NULL,
  url       TEXT NOT NULL,
  comment   TEXT
);
CREATE INDEX idx_rr_related_links_rr_id ON rr_related_links(rr_id);

CREATE TABLE rr_work_item_links (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id        UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  link_type    TEXT NOT NULL CHECK (link_type IN ('user_story','child_task')),
  row_order    INT NOT NULL,
  work_item_id TEXT NOT NULL,
  comment      TEXT
);
CREATE INDEX idx_rr_work_item_links_rr_id ON rr_work_item_links(rr_id);

-- ============================================================================
-- §4 — Structured table-row content: shape-dedup tables
-- ============================================================================

CREATE TABLE rr_sample_data_rows (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id          UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_field   TEXT NOT NULL,
  row_order      INT NOT NULL,
  table_name     TEXT,
  column_name    TEXT,
  sample_value_1 TEXT,
  sample_value_2 TEXT,
  sample_value_3 TEXT
);
CREATE INDEX idx_rr_sample_data_rows_rr_id ON rr_sample_data_rows(rr_id);

CREATE TABLE rr_data_dictionary_rows (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id         UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_field  TEXT NOT NULL,
  row_order     INT NOT NULL,
  column_name   TEXT,
  data_type     TEXT,
  nullable      BOOLEAN,
  description   TEXT,
  pii_flag      BOOLEAN
);
CREATE INDEX idx_rr_data_dictionary_rows_rr_id ON rr_data_dictionary_rows(rr_id);

CREATE TABLE rr_dfd_reference_rows (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id             UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_field      TEXT NOT NULL,
  row_order         INT NOT NULL,
  reference_dataset TEXT,
  source_system     TEXT,
  version           TEXT,
  owner             TEXT,
  last_validated    DATE
);
CREATE INDEX idx_rr_dfd_reference_rows_rr_id ON rr_dfd_reference_rows(rr_id);

-- §4 — single-call-site tables (~20). Same shape: id, rr_id, row_order, named columns.

CREATE TABLE rr_kpi_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  kpi_name TEXT, target_value TEXT, measurement_method TEXT, owner TEXT
);
CREATE INDEX idx_rr_kpi_rows_rr_id ON rr_kpi_rows(rr_id);

CREATE TABLE rr_component_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  component TEXT, version TEXT, environment TEXT, owner TEXT
);
CREATE INDEX idx_rr_component_rows_rr_id ON rr_component_rows(rr_id);

CREATE TABLE rr_script_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  script_name TEXT, script_type TEXT, status TEXT, approver TEXT
);
CREATE INDEX idx_rr_script_rows_rr_id ON rr_script_rows(rr_id);

CREATE TABLE rr_dag_file_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  file_name TEXT, path TEXT, version TEXT, validated BOOLEAN
);
CREATE INDEX idx_rr_dag_file_rows_rr_id ON rr_dag_file_rows(rr_id);

CREATE TABLE rr_data_path_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  source_system TEXT, source_path TEXT, destination TEXT, target_path TEXT, format TEXT
);
CREATE INDEX idx_rr_data_path_rows_rr_id ON rr_data_path_rows(rr_id);

CREATE TABLE rr_kafka_topic_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  topic_name TEXT, partitions INT, retention TEXT, producer TEXT, consumer TEXT
);
CREATE INDEX idx_rr_kafka_topic_rows_rr_id ON rr_kafka_topic_rows(rr_id);

CREATE TABLE rr_es_index_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  index_name TEXT, shards INT, replicas INT, mapping_version TEXT, status TEXT
);
CREATE INDEX idx_rr_es_index_rows_rr_id ON rr_es_index_rows(rr_id);

CREATE TABLE rr_source_table_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  db TEXT, schema TEXT, table_name TEXT, row_count BIGINT, refresh_frequency TEXT
);
CREATE INDEX idx_rr_source_table_rows_rr_id ON rr_source_table_rows(rr_id);

CREATE TABLE rr_final_table_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  layer TEXT, table_name TEXT, description TEXT, owner TEXT, partition_key TEXT
);
CREATE INDEX idx_rr_final_table_rows_rr_id ON rr_final_table_rows(rr_id);

CREATE TABLE rr_job_mapping_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  job_name TEXT, source TEXT, target TEXT, schedule TEXT, sla TEXT
);
CREATE INDEX idx_rr_job_mapping_rows_rr_id ON rr_job_mapping_rows(rr_id);

CREATE TABLE rr_table_sample_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  column_name TEXT, sample_value_1 TEXT, sample_value_2 TEXT, sample_value_3 TEXT
);
CREATE INDEX idx_rr_table_sample_rows_rr_id ON rr_table_sample_rows(rr_id);

CREATE TABLE rr_table_freq_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  table_name TEXT, update_freq TEXT, volume_rows_per_day BIGINT, peak_time TEXT
);
CREATE INDEX idx_rr_table_freq_rows_rr_id ON rr_table_freq_rows(rr_id);

CREATE TABLE rr_reconciliation_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  control_id TEXT, control_type TEXT, source TEXT, target TEXT, threshold TEXT, status TEXT
);
CREATE INDEX idx_rr_reconciliation_rows_rr_id ON rr_reconciliation_rows(rr_id);

CREATE TABLE rr_cicd_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  pipeline TEXT, repo_url TEXT, branch TEXT, approver TEXT, last_deployed TIMESTAMPTZ
);
CREATE INDEX idx_rr_cicd_rows_rr_id ON rr_cicd_rows(rr_id);

CREATE TABLE rr_ad_group_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  ad_group TEXT, permission_level TEXT, environment TEXT, expiry DATE
);
CREATE INDEX idx_rr_ad_group_rows_rr_id ON rr_ad_group_rows(rr_id);

CREATE TABLE rr_impacted_table_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  table_name TEXT, layer TEXT, impact_type TEXT, description TEXT
);
CREATE INDEX idx_rr_impacted_table_rows_rr_id ON rr_impacted_table_rows(rr_id);

CREATE TABLE rr_delivery_artifact_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  file_name TEXT, description TEXT, size BIGINT, attachment_ref TEXT
);
CREATE INDEX idx_rr_delivery_artifact_rows_rr_id ON rr_delivery_artifact_rows(rr_id);

CREATE TABLE rr_dag_attachment_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  dag_name TEXT, pipeline TEXT, version TEXT, status TEXT
);
CREATE INDEX idx_rr_dag_attachment_rows_rr_id ON rr_dag_attachment_rows(rr_id);

CREATE TABLE rr_deployment_property_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  file_name TEXT, environment TEXT, config_key TEXT, last_modified TIMESTAMPTZ
);
CREATE INDEX idx_rr_deployment_property_rows_rr_id ON rr_deployment_property_rows(rr_id);

CREATE TABLE rr_bugfix_impacted_table_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), rr_id UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE, row_order INT NOT NULL,
  table_name TEXT, db_schema TEXT, impact_type TEXT, row_estimate BIGINT
);
CREATE INDEX idx_rr_bugfix_impacted_table_rows_rr_id ON rr_bugfix_impacted_table_rows(rr_id);

-- ============================================================================
-- §5 — Execution / Rollback / Sanity steps
-- ============================================================================

CREATE TABLE rr_steps (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id      UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  step_type  TEXT NOT NULL CHECK (step_type IN ('execution','rollback','sanity')),
  row_order  INT NOT NULL,
  step_text  TEXT NOT NULL
);
CREATE INDEX idx_rr_steps_rr_id ON rr_steps(rr_id);

-- ============================================================================
-- §6 — Attachments
-- ============================================================================

CREATE TABLE rr_attachments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id         UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  field_key     TEXT NOT NULL,
  file_name     TEXT NOT NULL,
  storage_path  TEXT NOT NULL,
  content_type  TEXT,
  size_bytes    BIGINT,
  uploaded_by   UUID NOT NULL REFERENCES users(id),
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rr_attachments_rr_id ON rr_attachments(rr_id);

-- ============================================================================
-- §7 — Carried-over operational tables (rr_members, bcr_codes,
-- tops_deployment_info, rr_approval_stages)
-- ============================================================================

CREATE TABLE rr_members (
  id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id   UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('developer','lead','pdm')),
  email   TEXT NOT NULL,
  user_id UUID REFERENCES users(id)   -- NULL = "invite pending" (§8)
);
CREATE INDEX idx_rr_members_rr_id  ON rr_members(rr_id);
CREATE INDEX idx_rr_members_user_id ON rr_members(user_id);

CREATE TABLE bcr_codes (
  cr_number TEXT PRIMARY KEY,
  rr_id     UUID REFERENCES rrs(id) ON DELETE SET NULL,   -- never CASCADE — code stays retired
  issued_by UUID REFERENCES users(id),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tops_deployment_info (
  rr_id                 UUID PRIMARY KEY REFERENCES rrs(id) ON DELETE CASCADE,
  cr_number             TEXT REFERENCES bcr_codes(cr_number),
  cr_executor           TEXT,
  cr_presentation_date  TEXT,
  planned_deployment    TEXT
);

CREATE TABLE rr_approval_stages (
  rr_id      UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id   TEXT NOT NULL,      -- 'privacy' | 'rr-team' | 'tops'
  status     TEXT NOT NULL CHECK (status IN ('pending','reviewing','approved','revise')),
  seq        INT NOT NULL,       -- default order: rr-team(0) -> privacy(1) -> tops(2), per §7's
                                  -- 2026-09-20 fix; Regularised-by-TOPs uses privacy->tops->rr-team
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ,
  PRIMARY KEY (rr_id, stage_id)
);
CREATE INDEX idx_rr_approval_stages_rr_id ON rr_approval_stages(rr_id);

-- ============================================================================
-- §8 — notifications (consolidated: base shape from server/db/client.ts +
-- recipient_user_id addition)
-- ============================================================================

CREATE TABLE notifications (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type               TEXT NOT NULL,
  target_role        TEXT,                       -- broadcast mode (existing)
  recipient_user_id  UUID REFERENCES users(id),   -- targeted mode (§8, for Share Access)
  title              TEXT NOT NULL,
  description        TEXT NOT NULL,
  rr_id              UUID REFERENCES rrs(id) ON DELETE SET NULL,
  read               BOOLEAN NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_rr_id ON notifications(rr_id);
CREATE INDEX idx_notifications_recipient_user_id ON notifications(recipient_user_id);

-- ============================================================================
-- §9 — RR summary + sign-off gate
-- ============================================================================

CREATE TABLE rr_summaries (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id               UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  version             INT NOT NULL,
  summary_text        TEXT NOT NULL,
  source_content_hash TEXT NOT NULL,
  generated_by        TEXT NOT NULL,
  generated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  status              TEXT NOT NULL DEFAULT 'pending_signoff' CHECK (status IN ('pending_signoff','approved','rejected','stale')),
  signed_off_by       UUID REFERENCES users(id),
  signed_off_at       TIMESTAMPTZ,
  rejection_reason    TEXT,
  UNIQUE (rr_id, version)
);

-- ============================================================================
-- §10 — Indexable content (summaries + document content, unified)
-- ============================================================================

CREATE TABLE rr_index_content (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id             UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  content_type      TEXT NOT NULL CHECK (content_type IN ('summary','document_section','table_rows')),
  source_ref        TEXT NOT NULL,
  chunk_text        TEXT NOT NULL,   -- §13 flags moving this to a secondary table; not done here yet
  eligible_at       TIMESTAMPTZ,
  indexed_at        TIMESTAMPTZ,
  embedding_version TEXT,
  data_domain       TEXT NOT NULL
);
CREATE INDEX idx_rr_index_content_rr_id ON rr_index_content(rr_id);
CREATE INDEX idx_rr_index_content_eligible ON rr_index_content(eligible_at) WHERE indexed_at IS NULL;

-- ============================================================================
-- §11 — Search agent (multi-turn)
-- ============================================================================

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
  raw_text                    TEXT NOT NULL,
  interpreted_intent          TEXT,
  extracted_scope             JSONB,
  applied_governance_filter   JSONB,
  model_used                  TEXT,
  latency_ms                  INT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rr_search_turns_thread_id ON rr_search_turns(thread_id);

CREATE TABLE rr_search_results (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  turn_id               UUID NOT NULL REFERENCES rr_search_turns(id) ON DELETE CASCADE,
  rr_index_content_id   UUID NOT NULL REFERENCES rr_index_content(id),
  rank                  INT NOT NULL,
  similarity_score      NUMERIC,
  clicked               BOOLEAN DEFAULT FALSE,
  clicked_at            TIMESTAMPTZ
);
CREATE INDEX idx_rr_search_results_turn_id ON rr_search_results(turn_id);

-- ============================================================================
-- §14 — RR lifecycle: stage transitions log + current-state snapshot
-- (state enum + on_hold_since already reflect §16 and §18's widening — built
-- directly into the CREATE TABLE below rather than as follow-on ALTERs, since
-- this is a fresh install, not a migration of an existing table)
-- ============================================================================

CREATE TABLE rr_stage_transitions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id    TEXT NOT NULL,
  from_status TEXT,
  to_status   TEXT NOT NULL CHECK (to_status IN ('pending','reviewing','approved','revise')),
  detail      TEXT,
  actor_id    UUID REFERENCES users(id),   -- NULL = system-triggered (§18's on-hold restart)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_rr_stage_transitions_rr_id ON rr_stage_transitions(rr_id);

CREATE TABLE rr_current_state (
  rr_id         UUID PRIMARY KEY REFERENCES rrs(id) ON DELETE CASCADE,
  state         TEXT NOT NULL CHECK (state IN (
                  'draft','pending','in_progress','completed',
                  'live','in_deployment_followup','closed',
                  'rejected','retired'
                )),
  on_hold_since TIMESTAMPTZ,   -- §18: NULL normally; set while a delay is flagged
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- §16 — Post-deployment phase: live tracking, DataKatalogam hand-off,
-- stage-role authorization
-- ============================================================================

CREATE TABLE rr_live_tracker (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id        UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('live','retired','rolled_back')),
  went_live_at TIMESTAMPTZ,
  retired_at   TIMESTAMPTZ
);
CREATE INDEX idx_rr_live_tracker_rr_id  ON rr_live_tracker(rr_id);
CREATE INDEX idx_rr_live_tracker_status ON rr_live_tracker(status);

CREATE TABLE rr_deployment_stages (
  rr_id      UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id   TEXT NOT NULL CHECK (stage_id IN (
               'pipeline_verification','entity_linking','catalog_data_dictionary',
               'validation','close'
             )),
  status     TEXT NOT NULL CHECK (status IN ('pending','in_progress','done')),
  seq        INT NOT NULL,
  updated_by UUID REFERENCES users(id),
  updated_at TIMESTAMPTZ,
  PRIMARY KEY (rr_id, stage_id)
);
CREATE INDEX idx_rr_deployment_stages_rr_id ON rr_deployment_stages(rr_id);

CREATE TABLE rr_deployment_transitions (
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

CREATE TABLE stage_role_permissions (
  stage_id TEXT NOT NULL,
  role     TEXT NOT NULL,
  PRIMARY KEY (stage_id, role)
);

INSERT INTO stage_role_permissions (stage_id, role) VALUES
  ('privacy', 'privacy'), ('privacy', 'admin'),
  ('rr-team', 'rr-team'), ('rr-team', 'rr-manager'), ('rr-team', 'admin'),
  ('tops', 'tops'), ('tops', 'admin'),
  ('pipeline_verification', 'rr-team'), ('pipeline_verification', 'admin'),
  ('entity_linking', 'data-engineer'), ('entity_linking', 'admin'),
  ('catalog_data_dictionary', 'pdm'), ('catalog_data_dictionary', 'admin'),
  ('validation', 'rr-team'), ('validation', 'admin'),
  ('close', 'rr-team'), ('close', 'admin');

-- ============================================================================
-- §17 — Per-team overview
-- ============================================================================

CREATE VIEW rr_stage_queue AS
  SELECT rr_id, stage_id, status FROM rr_approval_stages
  UNION ALL
  SELECT rr_id, stage_id, status FROM rr_deployment_stages;
