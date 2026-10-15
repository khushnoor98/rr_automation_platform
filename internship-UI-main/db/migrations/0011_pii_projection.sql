-- ============================================================================
-- Typed projection of the RR Document's sample-data and data-dictionary tables.
--
-- The document itself stays in rr_document_sections (one JSON string per table), which is what the UI
-- reads and writes. Unity Catalog can only tag real columns, so these two tables hold the same rows as
-- typed columns, rebuilt by the server after every save that touches a sample/dictionary table and
-- derived from the ALREADY-MASKED values. They are never written by the browser.
--   rr_sample_rows      one row per sample-table row; is_pii/pii_reason from shared/pii.ts
--   rr_dictionary_rows  one row per data-dictionary row
-- Row-level security is deliberately not enabled: nothing reads these through the portal, and 0003's
-- policies call rr_visible(), which Unity Catalog cannot evaluate (see docs/PLAN_PII_MASKING.md phase 6).
--
-- Run AS THE APP ROLE, after 0010. Idempotent.
-- ============================================================================

SET search_path TO rr_portal;

CREATE TABLE IF NOT EXISTS rr_sample_rows (
  rr_id          UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_key     TEXT NOT NULL,          -- 'infosec-sample' | 'tbl-sample-data' | 'tbl-sample' | 'minor-sample' | 'bug-sample'
  row_order      INT  NOT NULL,
  table_name     TEXT NOT NULL DEFAULT '',
  column_name    TEXT NOT NULL DEFAULT '',
  sample_value_1 TEXT NOT NULL DEFAULT '',
  sample_value_2 TEXT NOT NULL DEFAULT '',
  sample_value_3 TEXT NOT NULL DEFAULT '',
  is_pii         BOOLEAN NOT NULL DEFAULT false,
  pii_reason     TEXT CHECK (pii_reason IN ('flag', 'name')),   -- why the column is PII; NULL when it is not
  PRIMARY KEY (rr_id, source_key, row_order)
);

CREATE TABLE IF NOT EXISTS rr_dictionary_rows (
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  source_key  TEXT NOT NULL,             -- 'infosec-dict' | 'tbl-dict'
  row_order   INT  NOT NULL,
  column_name TEXT NOT NULL DEFAULT '',
  data_type   TEXT NOT NULL DEFAULT '',
  nullable    TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  pii_flag    TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (rr_id, source_key, row_order)
);
