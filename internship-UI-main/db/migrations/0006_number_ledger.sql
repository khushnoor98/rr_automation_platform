-- ============================================================================
-- RR Portal — number ledger (Use Case / ARB / RR numbers) + per-user notification state
--
-- Replaces the per-type sequences from 0004. Every human-facing number (UC-2026-001,
-- ARB-2026-001, RR-2026-001) is allocated through one path:
--   id_counters  — one row per (kind, year); bumped atomically in the same transaction as the
--                  insert that uses it, so a rolled-back request never burns a number and the
--                  count restarts each year.
--   id_ledger    — one row per number ever issued: who got it, when, its status
--                  (reserved -> used, or voided) and what it ended up attached to.
--                  external_ref is where DataKatalogam's own number goes once that sync exists.
--
-- Run AS THE APP ROLE (rr_portal_app), after 0004. Idempotent.
-- ============================================================================

SET search_path TO rr_portal;

CREATE TABLE IF NOT EXISTS id_counters (
  kind     TEXT NOT NULL CHECK (kind IN ('UC','ARB','RR')),
  year     INT  NOT NULL,
  last_seq INT  NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, year)
);

CREATE TABLE IF NOT EXISTS id_ledger (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         TEXT NOT NULL CHECK (kind IN ('UC','ARB','RR')),
  year         INT  NOT NULL,
  seq          INT  NOT NULL,
  number       TEXT NOT NULL UNIQUE,
  status       TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','used','voided')),
  entity_id    UUID,                                   -- the use_case / arb / rr row it became
  allocated_by UUID NOT NULL REFERENCES users(id),
  allocated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at      TIMESTAMPTZ,
  voided_at    TIMESTAMPTZ,
  void_reason  TEXT,
  external_ref TEXT,
  UNIQUE (kind, year, seq)
);
CREATE INDEX IF NOT EXISTS idx_id_ledger_allocated_by ON id_ledger(allocated_by, status);

-- The registry tables no longer mint their own numbers; the ledger does.
ALTER TABLE use_cases ALTER COLUMN use_case_number DROP DEFAULT;
ALTER TABLE arbs      ALTER COLUMN arb_number      DROP DEFAULT;
DROP SEQUENCE IF EXISTS use_case_number_seq;
DROP SEQUENCE IF EXISTS arb_number_seq;

-- Notifications are fanned out by role (target_role), so `read` / delete on the shared row
-- affected everyone in that role. Per-user state lives here instead: one row per
-- (notification, user) the first time that user reads or dismisses it.
CREATE TABLE IF NOT EXISTS notification_user_state (
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES users(id),
  read            BOOLEAN NOT NULL DEFAULT FALSE,
  dismissed       BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (notification_id, user_id)
);
