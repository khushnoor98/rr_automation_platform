-- ============================================================================
-- RR Portal — Lakebase (Postgres) legacy/carried-over tables
-- Real column types/FKs/UUIDs for the tables LAKEBASE_SCHEMA.md §7 explicitly
-- deferred from the main redesign ("keep current shape conceptually").
-- Column shapes taken directly from the current Delta DDL in server/db/client.ts.
--
-- source_approvals is intentionally NOT created here — flagged dead in the ERD
-- (docs/LAKEBASE_SCHEMA.md, Entity-Relationship Diagram section): no FK, unused.
--
-- Status/type columns on these tables (e.g. approval_requests.status,
-- impact_notifications.status) are left as plain TEXT, not CHECK-constrained —
-- the app itself uses inconsistent value sets for some of these across
-- different pages (e.g. impact_notifications sees both 'approved'/'rejected'
-- in seed data and 'acknowledged'/'escalated' in MyApprovalsPage.tsx). Since
-- this file is a faithful port, not a redesign, no enum is invented here.
-- ============================================================================

SET search_path TO rr_portal;

CREATE TABLE chat_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rr_id       UUID NOT NULL REFERENCES rrs(id) ON DELETE CASCADE,
  stage_id    TEXT NOT NULL,
  from_role   TEXT NOT NULL,
  text        TEXT NOT NULL,
  "timestamp" TEXT NOT NULL,              -- legacy display string, kept alongside created_at
  sender_id   UUID REFERENCES users(id),
  sender_name TEXT,
  sender_role TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_chat_messages_rr_id ON chat_messages(rr_id);

CREATE TABLE saved_teams (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  owner_id   UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_saved_teams_owner_id ON saved_teams(owner_id);

CREATE TABLE saved_team_members (
  id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),  -- fixed per ERD note (no real PK before)
  team_id UUID NOT NULL REFERENCES saved_teams(id) ON DELETE CASCADE,
  role    TEXT NOT NULL CHECK (role IN ('developer','lead','pdm')),
  email   TEXT NOT NULL
);
CREATE INDEX idx_saved_team_members_team_id ON saved_team_members(team_id);

CREATE TABLE approval_requests (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type       TEXT NOT NULL,
  rr_id      UUID REFERENCES rrs(id) ON DELETE SET NULL,
  owner_id   UUID NOT NULL REFERENCES users(id),
  data       JSONB,                       -- was an untyped STRING blob; real JSONB now
  status     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_approval_requests_rr_id ON approval_requests(rr_id);
CREATE INDEX idx_approval_requests_owner_id ON approval_requests(owner_id);

CREATE TABLE arb_numbers (
  owner_id   UUID PRIMARY KEY REFERENCES users(id),
  data       JSONB NOT NULL,               -- was an untyped STRING blob; real JSONB now
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE owned_databases (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    UUID NOT NULL REFERENCES users(id),
  path        TEXT NOT NULL,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_owned_databases_owner_id ON owned_databases(owner_id);

CREATE TABLE source_access_requests (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  db_id          UUID NOT NULL REFERENCES owned_databases(id),
  requested_by   UUID NOT NULL REFERENCES users(id),
  rr_id          UUID REFERENCES rrs(id) ON DELETE SET NULL,
  rr_title       TEXT,
  justification  TEXT,
  status         TEXT NOT NULL,
  denial_reason  TEXT,
  submitted_date TEXT,
  resolved_date  TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_source_access_requests_db_id ON source_access_requests(db_id);
CREATE INDEX idx_source_access_requests_rr_id ON source_access_requests(rr_id);
CREATE INDEX idx_source_access_requests_requested_by ON source_access_requests(requested_by);

CREATE TABLE impact_notifications (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            UUID NOT NULL REFERENCES users(id),
  team                TEXT NOT NULL,
  email               TEXT NOT NULL,
  rr_id               UUID REFERENCES rrs(id) ON DELETE SET NULL,
  rr_title            TEXT,
  impact_description  TEXT,
  notified_date       TEXT,
  status              TEXT NOT NULL,
  rejection_reason    TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_impact_notifications_owner_id ON impact_notifications(owner_id);
CREATE INDEX idx_impact_notifications_rr_id ON impact_notifications(rr_id);

CREATE TABLE arb_meetings (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id              UUID NOT NULL REFERENCES users(id),
  rr_id                 UUID REFERENCES rrs(id) ON DELETE SET NULL,
  rr_title              TEXT,
  meeting_iso           TIMESTAMPTZ,       -- was an ISO-format STRING; real TIMESTAMPTZ now
  meeting_display_date  TEXT,
  meeting_time          TEXT,
  meeting_type          TEXT,
  attendees             JSONB,             -- was a STRING; real JSONB array now
  approved              BOOLEAN NOT NULL DEFAULT FALSE,   -- was 0/1 INT
  rejected              BOOLEAN NOT NULL DEFAULT FALSE,   -- was 0/1 INT
  rejection_reason      TEXT,
  agenda                TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_arb_meetings_owner_id ON arb_meetings(owner_id);
CREATE INDEX idx_arb_meetings_rr_id ON arb_meetings(rr_id);
