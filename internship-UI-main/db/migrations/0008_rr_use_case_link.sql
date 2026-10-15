-- ============================================================================
-- rr_use_case_link — which registry use case an RR is linked to (process step 1a -> RR Form).
--
-- A link table, not a column on rrs: ALTERing rrs needs its owner (the Databricks identity that
-- ran 0001), which the app role is not, whereas the app role can create this. It also gets a real
-- foreign key to use_cases, so an RR can't point at a use case that doesn't exist. This replaces
-- the 0005 idea (rrs.use_case_number), which was never applied and has been removed.
--
-- Run AS THE APP ROLE (rr_portal_app), after 0004. Idempotent.
-- ============================================================================

SET search_path TO rr_portal;

CREATE TABLE IF NOT EXISTS rr_use_case_link (
  rr_id           UUID PRIMARY KEY REFERENCES rrs(id) ON DELETE CASCADE,
  use_case_number TEXT NOT NULL REFERENCES use_cases(use_case_number),
  linked_by       UUID REFERENCES users(id),
  linked_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rr_use_case_link_use_case ON rr_use_case_link(use_case_number);
