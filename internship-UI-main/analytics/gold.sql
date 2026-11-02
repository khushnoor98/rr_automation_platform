-- Gold: business-ready views over Silver. No passwords, emails or sample values.
-- Submitted RRs only in fact_rr (an RR is submitted once it has a display number); drafts are counted
-- separately in fact_draft_funnel. See docs/MEDALLION_DESIGN.md section 3 and docs/DASHBOARD_PROPOSAL.md section 8.

CREATE SCHEMA IF NOT EXISTS rr_analytics.gold COMMENT 'Business-ready facts and dimensions for dashboards and Genie (views over Silver)';

CREATE OR REPLACE VIEW rr_analytics.gold.dim_user AS
SELECT id AS user_id, name AS user_name, role AS user_role, is_seed FROM rr_analytics.silver.users;

-- target_hours is a DEMO placeholder (target_is_demo = true) until the in-charge supplies real stage targets.
CREATE OR REPLACE VIEW rr_analytics.gold.dim_stage AS
SELECT * FROM VALUES
  ('rr-team', 0, 'RR Team', 'rr-team', 48, true),
  ('privacy', 1, 'Privacy', 'privacy', 48, true),
  ('tops',    2, 'TOPs',    'tops',    48, true)
AS t(stage_id, default_seq, stage_name, owner_role, target_hours, target_is_demo);

-- One row per submitted RR per approval stage: send-backs, rounds, time to approval (decision 4).
CREATE OR REPLACE VIEW rr_analytics.gold.fact_stage_round AS
SELECT
  g.rr_id, g.stage_id, g.is_seed, g.review_started_at, g.approved_at, g.send_backs,
  (g.approved_at IS NOT NULL) AS is_approved,
  (g.approved_at IS NOT NULL AND g.send_backs = 0) AS first_time_approved,
  CASE WHEN g.approved_at IS NOT NULL THEN g.send_backs + 1 END AS rounds_to_approval,
  CASE WHEN g.approved_at IS NOT NULL AND g.review_started_at IS NOT NULL
       THEN round((unix_timestamp(g.approved_at) - unix_timestamp(g.review_started_at)) / 3600.0, 2) END AS hours_to_approval,
  coalesce(s.status = 'revise', false) AS currently_sent_back
FROM (
  SELECT t.rr_id, t.stage_id, t.is_seed,
         min(CASE WHEN t.to_status = 'reviewing' THEN t.created_at END) AS review_started_at,
         min(CASE WHEN t.to_status = 'approved' THEN t.created_at END) AS approved_at,
         count(CASE WHEN t.to_status = 'revise' THEN 1 END) AS send_backs
  FROM rr_analytics.silver.rr_stage_transitions t
  JOIN rr_analytics.silver.rrs r ON r.id = t.rr_id AND r.display_id IS NOT NULL AND r.display_id <> ''
  GROUP BY t.rr_id, t.stage_id, t.is_seed
) g
LEFT JOIN rr_analytics.silver.rr_approval_stages s ON s.rr_id = g.rr_id AND s.stage_id = g.stage_id;

CREATE OR REPLACE VIEW rr_analytics.gold.fact_rr AS
SELECT
  b.*,
  -- segments (decision 2): approval, deployment wait, post-deployment, and their sum
  round((unix_timestamp(b.approved_at) - unix_timestamp(b.submitted_at)) / 86400.0, 2) AS approval_days,
  round((unix_timestamp(b.went_live_at) - unix_timestamp(b.approved_at)) / 86400.0, 2) AS deployment_wait_days,
  round((unix_timestamp(b.closed_at) - unix_timestamp(b.went_live_at)) / 86400.0, 2) AS post_deploy_days,
  round((unix_timestamp(b.closed_at) - unix_timestamp(b.submitted_at)) / 86400.0, 2) AS end_to_end_days,
  round((unix_timestamp(coalesce(b.retired_at, b.as_of)) - unix_timestamp(b.went_live_at)) / 86400.0, 2) AS days_live,
  -- how close to release: the planned deployment date TOPs recorded, else the ETA; counted only until the RR is live
  coalesce(b.planned_deployment, b.eta) AS release_date,
  (b.planned_deployment IS NOT NULL) AS has_planned_deployment,
  CASE WHEN b.went_live_at IS NULL THEN datediff(coalesce(b.planned_deployment, b.eta), CAST(b.as_of AS DATE)) END AS days_to_release,
  -- overdue (decision 3): past ETA and not yet live
  (b.went_live_at IS NULL AND b.eta IS NOT NULL AND b.eta < CAST(b.as_of AS DATE)) AS is_overdue,
  CASE WHEN b.went_live_at IS NULL AND b.eta IS NOT NULL AND b.eta < CAST(b.as_of AS DATE)
       THEN datediff(CAST(b.as_of AS DATE), b.eta) END AS days_overdue,
  -- stale (decision 4): unfinished and no activity for 30 days (assumption)
  (b.rr_state IN ('pending', 'in_progress', 'rejected')
     AND datediff(CAST(b.as_of AS DATE), CAST(greatest(b.last_event_at, b.last_edited_at) AS DATE)) > 30) AS is_stale,
  -- defect escape proxy (decision 5): a later Bug Fix RR points at this one
  (b.first_bugfix_at IS NOT NULL) AS has_later_bugfix,
  CASE WHEN b.first_bugfix_at IS NOT NULL AND b.rr_state = 'completed'
       THEN round((unix_timestamp(b.first_bugfix_at) - unix_timestamp(b.completed_at)) / 86400.0, 1) END AS days_to_first_bugfix
FROM (
  SELECT
    r.id AS rr_id, r.display_id, r.title, r.rr_type, r.is_seed,
    c.state AS rr_state,
    r.created_by AS owner_user_id, u.user_name AS owner_name,
    r.created_at, t.submitted_at, r.last_edited_at, t.last_event_at,
    r.eta, r.eta_change_reason, td.planned_deployment,
    r.deployment_type, r.business_vertical, r.platform,
    r.regularised_by_tops, r.infosec_approval, r.parent_rr_id,
    r.est_dev_effort_hours, r.est_release_effort_hours, r.actual_dev_effort_hours, r.actual_release_effort_hours,
    l.use_case_number,
    CASE WHEN c.state = 'completed' THEN t.last_event_at END AS completed_at,
    CASE WHEN c.state = 'completed' THEN round((unix_timestamp(t.last_event_at) - unix_timestamp(t.submitted_at)) / 86400.0, 2) END AS cycle_days,
    CASE WHEN c.state = 'completed' THEN ap.tops_approved_at END AS approved_at,
    ap.total_send_backs, (ap.total_send_backs = 0 AND c.state = 'completed') AS is_clean_pass,
    lt.went_live_at, lt.retired_at,
    cl.closed_at,
    bf.first_bugfix_at,
    CASE WHEN r.is_seed THEN TIMESTAMP '2026-10-16 12:00:00' ELSE current_timestamp() END AS as_of  -- demo data has a frozen now
  FROM rr_analytics.silver.rrs r
  LEFT JOIN rr_analytics.silver.rr_current_state c ON c.rr_id = r.id
  LEFT JOIN rr_analytics.silver.rr_use_case_link l ON l.rr_id = r.id
  LEFT JOIN rr_analytics.gold.dim_user u ON u.user_id = r.created_by
  LEFT JOIN (SELECT rr_id, min(created_at) AS submitted_at, max(created_at) AS last_event_at
             FROM rr_analytics.silver.rr_stage_transitions GROUP BY rr_id) t ON t.rr_id = r.id
  LEFT JOIN (SELECT rr_id, sum(send_backs) AS total_send_backs,
                    max(CASE WHEN stage_id = 'tops' THEN approved_at END) AS tops_approved_at
             FROM rr_analytics.gold.fact_stage_round GROUP BY rr_id) ap ON ap.rr_id = r.id
  LEFT JOIN rr_analytics.silver.rr_live_tracker lt ON lt.rr_id = r.id
  LEFT JOIN (SELECT rr_id, TRY_CAST(planned_deployment AS DATE) AS planned_deployment
             FROM rr_analytics.silver.tops_deployment_info) td ON td.rr_id = r.id
  LEFT JOIN (SELECT rr_id, min(created_at) AS closed_at FROM rr_analytics.silver.rr_deployment_transitions
             WHERE stage_id = 'close' AND to_status = 'done' GROUP BY rr_id) cl ON cl.rr_id = r.id
  LEFT JOIN (SELECT parent_rr_id, min(created_at) AS first_bugfix_at FROM rr_analytics.silver.rrs
             WHERE rr_type = 'bug-fix' AND parent_rr_id IS NOT NULL GROUP BY parent_rr_id) bf ON bf.parent_rr_id = r.id
  WHERE r.display_id IS NOT NULL AND r.display_id <> ''
) b;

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

-- Current status per stage, how long a waiting stage has waited, and whether that is beyond the (demo) target.
CREATE OR REPLACE VIEW rr_analytics.gold.fact_stage_status AS
SELECT x.*,
       (x.is_waiting_on_team AND x.hours_waiting > x.target_hours) AS is_beyond_target
FROM (
  SELECT s.rr_id, f.display_id, f.is_seed, s.stage_id, s.seq, s.status, s.updated_at, s.updated_by,
         (s.status = 'reviewing') AS is_waiting_on_team,
         CASE WHEN s.status = 'reviewing'
              THEN round((unix_timestamp(f.as_of) - unix_timestamp(coalesce(s.updated_at, f.submitted_at))) / 3600.0, 1) END AS hours_waiting,  -- the portal leaves updated_at empty on the first stage
         d.target_hours, d.target_is_demo
  FROM rr_analytics.silver.rr_approval_stages s
  JOIN rr_analytics.gold.fact_rr f ON f.rr_id = s.rr_id
  LEFT JOIN rr_analytics.gold.dim_stage d ON d.stage_id = s.stage_id
) x;

-- One row per submitted RR per post-deployment follow-up step.
CREATE OR REPLACE VIEW rr_analytics.gold.fact_deployment_event AS
SELECT
  s.rr_id, f.display_id, f.is_seed, s.stage_id, s.seq, s.status, s.updated_by AS actor_id,
  tr.started_at, tr.done_at,
  round((unix_timestamp(tr.done_at) - unix_timestamp(tr.started_at)) / 3600.0, 2) AS duration_hours,
  f.went_live_at, f.retired_at
FROM rr_analytics.silver.rr_deployment_stages s
JOIN rr_analytics.gold.fact_rr f ON f.rr_id = s.rr_id
LEFT JOIN (SELECT rr_id, stage_id,
                  min(CASE WHEN to_status = 'in_progress' THEN created_at END) AS started_at,
                  min(CASE WHEN to_status = 'done' THEN created_at END) AS done_at
           FROM rr_analytics.silver.rr_deployment_transitions GROUP BY rr_id, stage_id) tr
  ON tr.rr_id = s.rr_id AND tr.stage_id = s.stage_id;

CREATE OR REPLACE VIEW rr_analytics.gold.fact_draft_funnel AS
SELECT date_trunc('month', r.created_at) AS month,
       r.is_seed, count(*) AS rrs_created,
       count(*) FILTER (WHERE r.display_id IS NOT NULL AND r.display_id <> '') AS rrs_submitted,
       count(*) FILTER (WHERE r.display_id IS NULL OR r.display_id = '') AS rrs_still_draft
FROM rr_analytics.silver.rrs r
GROUP BY 1, r.is_seed;
