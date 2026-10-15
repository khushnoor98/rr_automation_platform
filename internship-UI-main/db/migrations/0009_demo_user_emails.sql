-- ============================================================================
-- Demo user emails + linking existing RR members to users.
--
-- A developer or PDM only sees an RR they created or are a member of (0003's rrs_select_scope),
-- and membership is matched by email: rr_members.user_id is set when a member's email equals a
-- user's email. The demo users had NULL emails, so no member ever matched and a PDM could never
-- see the RR a developer created for them — nor do their post-deployment step.
--
-- Demo emails are <username>@rrportal.demo. Put those in an RR's Developer / Lead / PDM team to
-- give that login access. Run AS THE APP ROLE, after 0008. Idempotent.
-- ============================================================================

SET search_path TO rr_portal;

UPDATE users SET email = username || '@rrportal.demo' WHERE email IS NULL;

UPDATE rr_members m
SET user_id = u.id
FROM users u
WHERE m.user_id IS NULL AND lower(m.email) = lower(u.email);
