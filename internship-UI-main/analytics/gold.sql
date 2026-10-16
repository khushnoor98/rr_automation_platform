-- Gold: business-ready views over Silver. No passwords, emails or sample values.
-- Submitted RRs only in fact_rr (an RR is submitted once it has a display number); drafts are counted
-- separately in fact_draft_funnel. See docs/MEDALLION_DESIGN.md section 3.

CREATE SCHEMA IF NOT EXISTS rr_analytics.gold COMMENT 'Business-ready facts and dimensions for dashboards and Genie (views over Silver)';

CREATE OR REPLACE VIEW rr_analytics.gold.dim_user AS
SELECT id AS user_id, name AS user_name, role AS user_role, is_seed FROM rr_analytics.silver.users;

CREATE OR REPLACE VIEW rr_analytics.gold.dim_stage AS
SELECT * FROM VALUES
  ('rr-team', 0, 'RR Team', 'rr-team'),
  ('privacy', 1, 'Privacy', 'privacy'),
  ('tops',    2, 'TOPs',    'tops')
AS t(stage_id, default_seq, stage_name, owner_role);

CREATE OR REPLACE VIEW rr_analytics.gold.fact_rr AS
SELECT
  r.id AS rr_id, r.display_id, r.title, r.rr_type, r.is_seed,
  c.state AS rr_state,
  r.created_by AS owner_user_id, u.user_name AS owner_name,
  r.created_at, t.submitted_at, r.last_edited_at,
  r.eta, r.eta_change_reason,
  r.deployment_type, r.business_vertical, r.platform,
  r.regularised_by_tops, r.infosec_approval, r.parent_rr_id,
  r.est_dev_effort_hours, r.est_release_effort_hours, r.actual_dev_effort_hours, r.actual_release_effort_hours,
  l.use_case_number,
  CASE WHEN c.state = 'completed' THEN t.last_event_at END AS completed_at,
  CASE WHEN c.state = 'completed' THEN round((unix_timestamp(t.last_event_at) - unix_timestamp(t.submitted_at)) / 86400.0, 2) END AS cycle_days
FROM rr_analytics.silver.rrs r
LEFT JOIN rr_analytics.silver.rr_current_state c ON c.rr_id = r.id
LEFT JOIN rr_analytics.silver.rr_use_case_link l ON l.rr_id = r.id
LEFT JOIN rr_analytics.gold.dim_user u ON u.user_id = r.created_by
LEFT JOIN (SELECT rr_id, min(created_at) AS submitted_at, max(created_at) AS last_event_at
           FROM rr_analytics.silver.rr_stage_transitions GROUP BY rr_id) t ON t.rr_id = r.id
WHERE r.display_id IS NOT NULL AND r.display_id <> '';

CREATE OR REPLACE VIEW rr_analytics.gold.fact_stage_event AS
SELECT
  e.id AS event_id, e.rr_id, f.display_id, f.is_seed, e.stage_id, e.from_status, e.to_status,
  e.actor_id, u.user_name AS actor_name, u.user_role AS actor_role,
  (e.actor_id IS NULL) AS is_system_event,
  e.created_at AS event_at,
  round((unix_timestamp(e.created_at) - unix_timestamp(lag(e.created_at) OVER (PARTITION BY e.rr_id, e.stage_id ORDER BY e.created_at))) / 3600.0, 2) AS hours_since_prev_event_in_stage,
  (e.to_status = 'revise') AS is_rework
FROM rr_analytics.silver.rr_stage_transitions e
JOIN rr_analytics.gold.fact_rr f ON f.rr_id = e.rr_id
LEFT JOIN rr_analytics.gold.dim_user u ON u.user_id = e.actor_id;

CREATE OR REPLACE VIEW rr_analytics.gold.fact_stage_status AS
SELECT s.rr_id, f.display_id, f.is_seed, s.stage_id, s.seq, s.status, s.updated_at, s.updated_by,
       (s.status = 'reviewing') AS is_waiting_on_team
FROM rr_analytics.silver.rr_approval_stages s
JOIN rr_analytics.gold.fact_rr f ON f.rr_id = s.rr_id;

CREATE OR REPLACE VIEW rr_analytics.gold.fact_draft_funnel AS
SELECT date_trunc('month', r.created_at) AS month,
       r.is_seed, count(*) AS rrs_created,
       count(*) FILTER (WHERE r.display_id IS NOT NULL AND r.display_id <> '') AS rrs_submitted,
       count(*) FILTER (WHERE r.display_id IS NULL OR r.display_id = '') AS rrs_still_draft
FROM rr_analytics.silver.rrs r
GROUP BY 1, r.is_seed;
