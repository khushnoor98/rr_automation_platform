-- ============================================================================
-- Seed the number ledger with RR numbers that already exist (RR-YYYY-NNN on rrs.display_id),
-- so the first number the ledger issues continues after them instead of colliding.
-- Run AS THE APP ROLE, after 0006. Idempotent.
-- ============================================================================

SET search_path TO rr_portal;

INSERT INTO id_ledger (kind, year, seq, number, status, entity_id, allocated_by, allocated_at, used_at)
SELECT 'RR',
       substring(display_id from '^RR-(\d{4})-\d+$')::int,
       substring(display_id from '^RR-\d{4}-(\d+)$')::int,
       display_id, 'used', id, created_by, created_at, created_at
FROM rrs
WHERE display_id ~ '^RR-\d{4}-\d+$'
ON CONFLICT (number) DO NOTHING;

INSERT INTO id_counters (kind, year, last_seq)
SELECT 'RR', year, MAX(seq) FROM id_ledger WHERE kind = 'RR' GROUP BY year
ON CONFLICT (kind, year) DO UPDATE SET last_seq = GREATEST(id_counters.last_seq, EXCLUDED.last_seq);
