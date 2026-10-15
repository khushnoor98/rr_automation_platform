-- ============================================================================
-- RR Portal — Postgres Row-Level Security backstop
--
-- Context: the app has repeatedly shipped routes that forgot to filter an RR (or a
-- table keyed by rr_id) by who's allowed to see it — GET /rrs/:id is the current live
-- example: it does `SELECT * FROM rrs WHERE id = ?` with no ownership/membership/
-- submitted check at all, unlike GET /rrs which the app layer does scope correctly.
-- This migration pushes that same scoping rule into Postgres itself, as a backstop:
-- from here on, a route handler that forgets to filter fails safe (returns nothing /
-- 404) instead of leaking another RR's contents.
--
-- Scope, deliberately narrow:
--   - SELECT only. INSERT/UPDATE/DELETE policies below are permissive (USING/WITH CHECK
--     true) — write authorization stays exactly where it is today, in app code
--     (canModifyRR, canApproveStage, etc. in server/routes/rrs.ts and middleware/auth.ts).
--     Mirroring every write-permission path into RLS policies too is a much larger,
--     separate piece of work with real risk of breaking legitimate writes; this pass
--     targets the specific bug class actually found this session (missing read scoping).
--   - Applies to `rrs` and every table with a NOT NULL rr_id FK back to it (CASCADE
--     child rows — the ~28 tables that hold an RR's actual document content: use cases,
--     table rows, steps, attachments, stage/transition history, chat, etc). Legacy
--     tables carried over from the pre-Lakebase schema whose rr_id is nullable
--     (approval_requests, source_access_requests, impact_notifications, arb_meetings,
--     bcr_codes) are NOT included — those are owner_id-scoped, not RR-membership-scoped,
--     and forcing rr_visible() on them would hide rows their existing access model
--     still needs visible. notifications is excluded for the same reason (target_role /
--     recipient_user_id-scoped).
--   - rr_members is deliberately excluded from the generic sweep below — see the note
--     just above its own section for why, and what's still open there.
--
-- Mechanism: every request sets two session-local values (app.current_user_id,
-- app.current_role) from the verified JWT before running any query — see
-- server/db/request-context.ts (the SET) and server/middleware/auth.ts (where the
-- verified identity comes from). Policies below read those two values, never anything
-- client-supplied directly, so a request can't spoof its own scope.
--
-- Run once, after 0001 and 0002, against Lakebase. Not idempotent (matches 0001/0002).
-- ============================================================================

SET search_path TO rr_portal;

-- ── Identity accessors ──────────────────────────────────────────────────────────

CREATE FUNCTION current_app_user_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid
$$;

CREATE FUNCTION current_app_role() RETURNS text
LANGUAGE sql STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_role', true), '')
$$;

-- ============================================================================
-- rrs — the source of truth for who can see a given RR at all.
--
-- Mirrors GET /rrs's scoping (server/routes/rrs.ts, "GET /rrs — list all"):
--   admin                      — everything
--   developer / pdm            — RRs they created, or are a member of (rr_members),
--                                 drafts included (still theirs to keep editing)
--   every other role           — only RRs that have actually been submitted
--                                 (display_id set); a draft was never sent to anyone
--
-- No app.current_role set at all (a query outside any request, e.g. startup code) ends
-- up on the ELSE branch — display_id IS NOT NULL — the same least-privilege default an
-- unrecognized/reviewer role gets, never "everything" and never "everything of mine".
-- ============================================================================

ALTER TABLE rrs ENABLE ROW LEVEL SECURITY;
ALTER TABLE rrs FORCE ROW LEVEL SECURITY;   -- applies even to the table's own owner —
                                             -- the app connects as that owner (single
                                             -- shared credential, see LAKEBASE_USER)

CREATE POLICY rrs_select_scope ON rrs
FOR SELECT
USING (
  CASE
    WHEN current_app_role() = 'admin' THEN true
    WHEN current_app_role() IN ('developer', 'pdm') THEN
      created_by = current_app_user_id()
      OR EXISTS (
        SELECT 1 FROM rr_members m
        WHERE m.rr_id = rrs.id AND m.user_id = current_app_user_id()
      )
    ELSE
      display_id IS NOT NULL
  END
);

-- Writes: unrestricted at this layer (see "Scope, deliberately narrow" above).
CREATE POLICY rrs_insert_open ON rrs FOR INSERT WITH CHECK (true);
CREATE POLICY rrs_update_open ON rrs FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY rrs_delete_open ON rrs FOR DELETE USING (true);

-- ── rr_visible(rr_id) — the same check, reusable from every child table's policy ──
--
-- Deliberately NOT security definer / no row_security tricks: it just runs
-- `SELECT ... FROM rrs WHERE id = p_rr_id` as the calling role, which is already
-- subject to rrs_select_scope above (rrs is FORCE'd) — so EXISTS(...) here reduces to
-- exactly "does this rr_id satisfy rrs' own policy", with the branch logic defined in
-- exactly one place.
CREATE FUNCTION rr_visible(p_rr_id uuid) RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT EXISTS (SELECT 1 FROM rrs WHERE id = p_rr_id)
$$;

-- ============================================================================
-- rr_members — deliberately excluded from the sweep below, even though its own rr_id
-- column is NOT NULL and would otherwise qualify.
--
-- Why: rrs_select_scope's membership check (above) queries rr_members. If rr_members
-- also enforced `rr_visible(rr_id)` — which itself queries rrs — the two policies would
-- call each other for the same row: checking whether an RR is visible would require
-- checking rr_members, which would require checking whether that RR is visible, forever.
-- Breaking that cycle correctly (e.g. a SECURITY DEFINER function that's actually exempt
-- from rr_members' policy) needs either a Postgres role with BYPASSRLS or a second,
-- non-owning connection role for the app to run as — neither of which exists yet in this
-- single-shared-credential setup, and provisioning one is a real deployment change, which
-- this migration was scoped to avoid.
--
-- Net effect: rr_members rows (RR team member emails) stay governed by app code only,
-- same as every table today, before this migration. That's a real residual gap — email
-- addresses reachable through a handler that joins in rr_members without checking the
-- parent RR first — just a narrower one than "the entire RR document," and not a
-- regression this migration introduces. Tracked as follow-up, not solved here.
-- ============================================================================

-- ============================================================================
-- Every other table that holds a piece of an RR's actual content: enable + force RLS,
-- gate SELECT on rr_visible(rr_id), leave writes permissive. Matched dynamically by
-- "has a NOT NULL rr_id column" rather than a hand-maintained table list, so a table
-- added later that follows the same convention (rr_id UUID NOT NULL REFERENCES rrs(id)
-- ON DELETE CASCADE) is covered automatically — the exact "two sources of truth,
-- manually kept in sync" drift this project just fixed for canApproveStage.
-- ============================================================================

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT c.relname
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'rr_portal'
      AND c.relkind = 'r'
      AND a.attname = 'rr_id'
      AND a.attnotnull
      AND NOT a.attisdropped
      AND c.relname NOT IN ('rrs', 'rr_members')
  LOOP
    EXECUTE format('ALTER TABLE rr_portal.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE rr_portal.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON rr_portal.%I FOR SELECT USING (rr_portal.rr_visible(rr_id))',
      tbl || '_select_scope', tbl
    );
    EXECUTE format('CREATE POLICY %I ON rr_portal.%I FOR INSERT WITH CHECK (true)', tbl || '_insert_open', tbl);
    EXECUTE format('CREATE POLICY %I ON rr_portal.%I FOR UPDATE USING (true) WITH CHECK (true)', tbl || '_update_open', tbl);
    EXECUTE format('CREATE POLICY %I ON rr_portal.%I FOR DELETE USING (true)', tbl || '_delete_open', tbl);
    RAISE NOTICE 'RLS applied to rr_portal.%', tbl;
  END LOOP;
END $$;
