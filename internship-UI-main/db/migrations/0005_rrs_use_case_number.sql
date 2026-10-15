-- ============================================================================
-- rrs.use_case_number — the link from an RR to its registry use case (0004).
--
-- Run AS rrs's OWNER (the Databricks identity that ran 0001), e.g. in the Lakebase SQL
-- editor. The app role (rr_portal_app) cannot ALTER rrs: "must be owner of table rrs".
-- Idempotent. Not an FK: rrs.arb_number is already free text on older rows, so the PATCH
-- route validates numbers against the registry instead.
-- ============================================================================

SET search_path TO rr_portal;

ALTER TABLE rrs ADD COLUMN IF NOT EXISTS use_case_number TEXT;
