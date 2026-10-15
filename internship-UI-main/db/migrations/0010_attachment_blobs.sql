-- ============================================================================
-- File contents for rr_attachments.
--
-- rr_attachments (0001) holds the metadata; its storage_path says where the bytes live. There is no
-- file storage in this workspace yet, so the bytes go in Postgres as bytea (storage_path = 'db:<id>').
-- That is fine for screenshots and approval mails capped at 8 MB; the real home for larger or more
-- numerous files is a Unity Catalog Volume, and switching is a backend-only change (new
-- storage_path scheme, same table and routes).
--
-- Run AS THE APP ROLE, after 0009. Idempotent.
-- ============================================================================

SET search_path TO rr_portal;

CREATE TABLE IF NOT EXISTS rr_attachment_blobs (
  attachment_id UUID PRIMARY KEY REFERENCES rr_attachments(id) ON DELETE CASCADE,
  data          BYTEA NOT NULL
);
