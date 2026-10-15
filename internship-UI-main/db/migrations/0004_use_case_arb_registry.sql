-- ============================================================================
-- RR Portal — Use Case / ARB registry
--
-- The real process (docs/RR_PROCESS_MAP.md steps 1a/1b) creates a Use Case, and for a
-- Normal RR an ARB, BEFORE the RR Form, then links them on the form. DataKatalogam issues
-- those numbers in the real process; until it's integrated, the portal is the registry:
-- the database mints the number (so it can't be typed, duplicated or invented) and the RR
-- Form picks from what exists.
--
-- Idempotent (IF NOT EXISTS throughout), unlike 0001-0003. Run after 0003. 0006 later replaces
-- the sequences below with the number ledger.
--
-- Run this one AS THE APP ROLE (rr_portal_app), not as the table owner: the tables must be
-- owned by the role the server connects as, which has no grants on tables someone else created.
-- The RR -> use case link is in 0008 (a link table); numbers come from the ledger (0006).
-- ============================================================================

SET search_path TO rr_portal;

CREATE SEQUENCE IF NOT EXISTS use_case_number_seq;
CREATE SEQUENCE IF NOT EXISTS arb_number_seq;

CREATE TABLE IF NOT EXISTS use_cases (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  use_case_number     TEXT NOT NULL UNIQUE DEFAULT (
                        'UC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('use_case_number_seq')::text, 3, '0')
                      ),
  title               TEXT NOT NULL,
  description         TEXT,
  acceptance_criteria TEXT,
  link                TEXT,
  business_vertical   TEXT,
  platform            TEXT,
  priority            TEXT,
  pdm_owner           TEXT,
  business_team       TEXT,
  created_by          UUID NOT NULL REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS arbs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  arb_number       TEXT NOT NULL UNIQUE DEFAULT (
                     'ARB-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('arb_number_seq')::text, 3, '0')
                   ),
  use_case_number  TEXT NOT NULL REFERENCES use_cases(use_case_number),
  name             TEXT NOT NULL,
  status           TEXT,
  schedule_date    DATE,
  data             JSONB NOT NULL DEFAULT '{}'::jsonb,   -- the rest of the ARB form (host, lead, queue analysis, ...)
  created_by       UUID NOT NULL REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_arbs_use_case_number ON arbs(use_case_number);
