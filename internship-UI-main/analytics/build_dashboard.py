"""Builds the 'RR Analytics v2' AI/BI dashboard definition (5 pages on one grid, one colour system).

Usage:  python build_dashboard.py <dashboard_id> [manager] > dashboard.lvdash.json
        "manager" builds the RR Manager version: only Overview, Teams and queues and After deployment (plus Filters),
        same datasets and fields. A published dashboard link shows every page, so a role that should see fewer pages
        gets its own dashboard rather than a view of this one.
Layout rules: 12-column grid. Every page = header band (y0, h2) -> 4 KPI tiles (y2, w3 h3) -> chart rows
(w6 or w12). Filters live on one shared Filters page. KPI choices are placeholders until each page is agreed.
"""
import json, sys

DASH = sys.argv[1] if len(sys.argv) > 1 else "DASHBOARD_ID"
VARIANT = sys.argv[2] if len(sys.argv) > 2 else "full"

# ---- colour system (validated reference palette; see dataviz skill) --------------------------------
BLUE, ORANGE, AQUA, YELLOW, MAGENTA, GREEN, VIOLET, RED = (
    "#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948")
GOOD, WARN, SERIOUS, CRIT = "#0ca30c", "#fab219", "#ec835a", "#d03b3b"
TYPE_COLORS = {"Normal RR": BLUE, "Minor RR": AQUA, "Bug Fix": ORANGE}          # release type
TEAM_COLORS = {"RR Team": VIOLET, "Privacy": MAGENTA, "TOPs": YELLOW}           # approving team
STATE_COLORS = {"Completed": GOOD, "In progress": BLUE, "Sent back": SERIOUS}    # RR state
READY_COLORS = {"Approved": GOOD, "Not yet approved": SERIOUS}                      # readiness for release
KIND_COLORS = {"Approved so far": GREEN, "Waiting now": ORANGE}
STEP_COLORS = {"Pipeline verification": "#9ec5f4", "Entity linking": "#6da7ec",  # follow-up steps: one blue ramp
               "Data dictionary": "#3987e5", "Validation": "#256abf", "Close": "#184f95"}

# ---- datasets -------------------------------------------------------------------------------------
G = "rr_analytics.gold"
FILT = """CASE f.rr_type WHEN 'normal' THEN 'Normal RR' WHEN 'minor' THEN 'Minor RR' ELSE 'Bug Fix' END AS type_label,
       CASE WHEN f.is_seed THEN 'Demo' ELSE 'Real' END AS data_source,
       f.business_vertical, f.platform, f.submitted_at,
       CASE f.rr_state WHEN 'completed' THEN 'Completed' WHEN 'rejected' THEN 'Sent back' ELSE 'In progress' END AS state_label,
       f.owner_name"""
# who an RR is with right now: the team it is waiting on, else why nobody is
WITH_WHOM = """COALESCE(hd.stage_name, CASE f.rr_state WHEN 'completed' THEN 'Approved, not yet live' WHEN 'rejected' THEN 'Sent back to developer' ELSE 'Not in review' END) AS with_whom"""
HOLDER_JOIN = f"""LEFT JOIN {G}.fact_stage_status hs ON hs.rr_id = f.rr_id AND hs.is_waiting_on_team
LEFT JOIN {G}.dim_stage hd ON hd.stage_id = hs.stage_id"""
DATASETS = {
    "ds_rr": ("RR facts", f"""SELECT f.*,
       CASE f.rr_type WHEN 'normal' THEN 'Normal RR' WHEN 'minor' THEN 'Minor RR' ELSE 'Bug Fix' END AS type_label,
       CASE WHEN f.is_seed THEN 'Demo' ELSE 'Real' END AS data_source,
       CASE f.rr_state WHEN 'completed' THEN 'Completed' WHEN 'rejected' THEN 'Sent back' ELSE 'In progress' END AS state_label,
       CASE WHEN f.eta_change_reason = '' THEN NULL ELSE f.eta_change_reason END AS slip_reason,
       CAST(f.is_overdue AS INT) AS overdue_n, CAST(f.is_clean_pass AS INT) AS clean_n, CAST(f.total_send_backs > 0 AS INT) AS rework_n,
       CAST(f.is_stale AS INT) AS stale_n, CAST(COALESCE(f.has_later_bugfix, false) AS INT) AS escape_n,
       CAST(f.went_live_at IS NOT NULL AS INT) AS live_n, CAST(f.rr_state <> 'completed' AS INT) AS open_n,
       CAST(f.went_live_at IS NULL AS INT) AS notlive_n,
       CAST(f.total_send_backs > 0 AS INT) * 100 AS rework_pct,
       CAST(coalesce(f.went_live_at IS NULL AND f.days_to_release BETWEEN 0 AND 7, false) AS INT) AS due_soon_n,
       CAST(coalesce(f.went_live_at IS NULL AND f.rr_state <> 'completed' AND f.days_to_release BETWEEN 0 AND 7, false) AS INT) AS risk_n
FROM {G}.fact_rr f
WHERE f.is_seed"""),
    "ds_waiting": ("Waiting on a team", f"""SELECT s.rr_id, s.display_id, d.stage_name AS team, s.hours_waiting, ROUND(s.hours_waiting / 24, 1) AS days_waiting,
       CASE WHEN s.hours_waiting < 24 THEN '0-1 days' WHEN s.hours_waiting < 72 THEN '1-3 days' WHEN s.hours_waiting < 168 THEN '3-7 days' ELSE '7+ days' END AS wait_bucket,
       s.is_beyond_target, CAST(s.is_beyond_target AS INT) AS beyond_n, CASE WHEN s.is_beyond_target THEN 'Yes' ELSE 'No' END AS beyond_flag,
       CAST(f.is_overdue AS INT) AS overdue_n, f.days_overdue, f.days_to_release, f.title, f.eta, {FILT}
FROM {G}.fact_stage_status s JOIN {G}.fact_rr f ON f.rr_id = s.rr_id JOIN {G}.dim_stage d ON d.stage_id = s.stage_id
WHERE s.is_waiting_on_team AND f.is_seed
ORDER BY s.hours_waiting DESC"""),
    "ds_rounds": ("Reviews per stage", f"""SELECT r.rr_id, d.stage_name AS team, d.default_seq, r.send_backs, r.is_approved, r.first_time_approved,
       r.rounds_to_approval, r.hours_to_approval, r.approved_at AS stage_approved_at, r.currently_sent_back, CAST(r.first_time_approved AS INT) AS fta_n, 100 * CAST(r.first_time_approved AS INT) AS fta_pct, CAST(r.is_approved AS INT) AS approved_n, {FILT}
FROM {G}.fact_stage_round r JOIN {G}.fact_rr f ON f.rr_id = r.rr_id JOIN {G}.dim_stage d ON d.stage_id = r.stage_id
WHERE f.is_seed"""),
    "ds_events": ("Reviewer actions", f"""SELECT e.event_id, e.rr_id, e.actor_name AS reviewer, d.stage_name AS team, e.to_status, e.event_at,
       CAST(e.to_status = 'approved' AS INT) AS approved_n, CAST(e.is_rework AS INT) AS sentback_n, e.hours_since_prev_event_in_stage AS hours_in_stage, {FILT}
FROM {G}.fact_stage_event e JOIN {G}.fact_rr f ON f.rr_id = e.rr_id JOIN {G}.dim_stage d ON d.stage_id = e.stage_id
WHERE f.is_seed AND NOT e.is_system_event AND e.to_status IN ('approved', 'revise')"""),
    "ds_deploy": ("Follow-up steps", f"""SELECT e.rr_id, e.seq,
       CASE e.stage_id WHEN 'pipeline_verification' THEN 'Pipeline verification' WHEN 'entity_linking' THEN 'Entity linking'
            WHEN 'catalog_data_dictionary' THEN 'Data dictionary' WHEN 'validation' THEN 'Validation' ELSE 'Close' END AS step,
       e.status, e.duration_hours, CAST(e.status <> 'done' AS INT) AS notdone_n, e.done_at, {FILT}
FROM {G}.fact_deployment_event e JOIN {G}.fact_rr f ON f.rr_id = e.rr_id
WHERE f.is_seed"""),
    "ds_slips": ("ETA slips", f"""SELECT f.rr_id, f.eta_change_reason AS slip_reason,
       GREATEST(DATEDIFF(CAST(COALESCE(f.went_live_at, f.as_of) AS DATE), f.eta), 0) AS days_late, {FILT}
FROM {G}.fact_rr f
WHERE f.is_seed AND f.eta_change_reason IS NOT NULL AND f.eta_change_reason <> ''"""),
    "ds_bugfix": ("Overdue Bug Fix RRs", f"""SELECT f.rr_id, f.display_id, f.title, f.eta, f.days_overdue, {WITH_WHOM}, {FILT}
FROM {G}.fact_rr f {HOLDER_JOIN}
WHERE f.is_seed AND f.rr_type = 'bug-fix' AND f.is_overdue
ORDER BY f.days_overdue DESC"""),
    "ds_overdue": ("Overdue RRs", f"""SELECT f.rr_id, f.display_id, f.title, f.eta, f.days_overdue, {WITH_WHOM}, {FILT}
FROM {G}.fact_rr f {HOLDER_JOIN}
WHERE f.is_seed AND f.is_overdue
ORDER BY f.days_overdue DESC"""),
    "ds_risk": ("RRs at risk", f"""SELECT f.rr_id, f.display_id, f.title, f.release_date, f.days_to_release,
       CASE WHEN f.has_planned_deployment THEN 'Planned deployment' ELSE 'ETA' END AS date_source, {WITH_WHOM}, {FILT}
FROM {G}.fact_rr f {HOLDER_JOIN}
WHERE f.is_seed AND f.went_live_at IS NULL AND f.rr_state <> 'completed' AND f.days_to_release BETWEEN 0 AND 7
ORDER BY f.days_to_release, f.display_id"""),
    "ds_team_load": ("Handled vs waiting by team", f"""SELECT d.stage_name AS team, 'Approved so far' AS kind, r.rr_id, {FILT}
FROM {G}.fact_stage_round r JOIN {G}.fact_rr f ON f.rr_id = r.rr_id JOIN {G}.dim_stage d ON d.stage_id = r.stage_id
WHERE f.is_seed AND r.is_approved
UNION ALL
SELECT d.stage_name AS team, 'Waiting now' AS kind, s.rr_id, {FILT}
FROM {G}.fact_stage_status s JOIN {G}.fact_rr f ON f.rr_id = s.rr_id JOIN {G}.dim_stage d ON d.stage_id = s.stage_id
WHERE f.is_seed AND s.is_waiting_on_team"""),
    "ds_release": ("RRs not yet live, by days to release", f"""SELECT f.rr_id, f.display_id, f.title, f.release_date, f.days_to_release,
       CASE WHEN f.days_to_release < 0 THEN '1. Past the date' WHEN f.days_to_release <= 7 THEN '2. Next 7 days'
            WHEN f.days_to_release <= 14 THEN '3. 8-14 days' WHEN f.days_to_release <= 30 THEN '4. 15-30 days' ELSE '5. Later' END AS release_bucket,
       CASE WHEN f.rr_state = 'completed' THEN 'Approved' ELSE 'Not yet approved' END AS readiness, {FILT}
FROM {G}.fact_rr f
WHERE f.is_seed AND f.went_live_at IS NULL AND f.release_date IS NOT NULL"""),
    "ds_upcoming": ("Releases coming up", f"""SELECT f.rr_id, f.display_id, f.title, f.release_date, f.days_to_release,
       CASE WHEN f.has_planned_deployment THEN 'Planned deployment' ELSE 'ETA' END AS date_source,
       CASE WHEN f.rr_state = 'completed' THEN 'Approved' ELSE 'Not yet approved' END AS readiness, {FILT}
FROM {G}.fact_rr f
WHERE f.is_seed AND f.went_live_at IS NULL AND f.days_to_release BETWEEN 0 AND 30
ORDER BY f.days_to_release, f.display_id"""),
    "ds_funnel": ("Draft funnel", f"""SELECT month, CASE WHEN is_seed THEN 'Demo' ELSE 'Real' END AS data_source,
       rrs_created, rrs_submitted, rrs_still_draft FROM {G}.fact_draft_funnel WHERE is_seed"""),
}
FILTER_FIELDS = [("submitted_at", "Submitted", "filter-date-range-picker"), ("type_label", "Release type", "filter-multi-select"),
                 ("business_vertical", "Business vertical", "filter-multi-select"), ("platform", "Platform", "filter-multi-select"),
                 ("team", "Team", "filter-multi-select"), ("state_label", "RR status", "filter-multi-select"),
                 ("owner_name", "Owner", "filter-multi-select")]
FILTERED = ["ds_rr", "ds_waiting", "ds_rounds", "ds_deploy", "ds_events", "ds_slips", "ds_bugfix", "ds_team_load", "ds_release", "ds_upcoming", "ds_overdue", "ds_risk"]
FIELD_DS = {"team": ["ds_waiting", "ds_rounds", "ds_events", "ds_team_load"]}   # only datasets that carry a team column

# ---- widget builders ------------------------------------------------------------------------------
def _f(name, expr): return {"name": name, "expression": expr}

def _q(ds, fields, disagg=False, orderby=None):
    q = {"datasetName": ds, "fields": [_f(*x) for x in fields], "disaggregated": disagg}
    return [{"name": "main_query", "query": q}]

def _frame(title, desc=None):
    fr = {"showTitle": True, "title": title}
    if desc: fr.update({"showDescription": True, "description": desc})
    return fr

def text(name, lines, x, y, w, h):
    return {"widget": {"name": name, "multilineTextboxSpec": {"lines": lines}}, "position": {"x": x, "y": y, "width": w, "height": h}}

def counter(name, ds, expr, title, x, desc=None, fmt=None, y=2):
    enc = {"value": {"fieldName": "v"}}
    if fmt == "pct": enc["value"]["format"] = {"type": "number-percent", "decimalPlaces": {"type": "exact", "places": 0}}
    if fmt == "int": enc["value"]["format"] = {"type": "number-plain", "abbreviation": "none", "decimalPlaces": {"type": "exact", "places": 0}}
    if fmt == "d1":  enc["value"]["format"] = {"type": "number-plain", "abbreviation": "none", "decimalPlaces": {"type": "exact", "places": 1}}
    spec = {"version": 2, "widgetType": "counter", "encodings": enc, "frame": _frame(title, desc)}
    return {"widget": {"name": name, "queries": _q(ds, [("v", expr)]), "spec": spec}, "position": {"x": x, "y": y, "width": 3, "height": 3}}

def _mappings(m): return [{"value": k, "color": v} for k, v in m.items()]

import re as _re
def _auto(alias, expr):
    """Editor naming: monthly(col), weekly(col), sum(col), count(col)... so widgets bind to their fields."""
    m = _re.fullmatch(r'DATE_TRUNC\("(MONTH|WEEK)", `(\w+)`\)', expr)
    if m: return ("monthly" if m.group(1) == "MONTH" else "weekly") + "(" + m.group(2) + ")"
    m = _re.fullmatch(r'(COUNT|SUM|AVG|MAX|MIN|MEDIAN)\((?:DISTINCT )?`(\w+)`\)', expr)
    if m: return m.group(1).lower() + "(" + m.group(2) + ")"
    m = _re.fullmatch(r'PERCENTILE_APPROX\(`(\w+)`, ([\d.]+)\)', expr)
    if m: return "percentile_" + str(int(float(m.group(2)) * 100)) + "(" + m.group(1) + ")"
    return alias

XNAMES = {"monthly(submitted_at)": "Month submitted", "monthly(approved_at)": "Month approved", "monthly(month)": "Month",
          "weekly(stage_approved_at)": "Week", "reviewer": "Reviewer", "bucket": "Waiting time", "monthly(submitted_at) ": "Month", "team": "Team", "step": "Step", "reason": "Reason", "t": "Release type"}
XNAMES.update({"v": "Business vertical", "p": "Platform", "b": "Days to release"})
CNAMES = {"t": "Release type", "tc": "Team", "s": "Status", "bc": "Waiting", "st": "Step", "kd": "Measure", "rd": "Readiness"}

def chart(name, kind, ds, title, x, y, w, h, xf, yf, color=None, cmap=None, layout=None, desc=None, ylabel=None, xlabel=None,
          xscale="categorical", order=None, ycolors=None, snames=None):
    """xf = (alias, expr); yf = [(alias, expr), ...]; color = (alias, expr) with cmap {value: hex}."""
    xf = (_auto(*xf), xf[1]); yf = [(_auto(a, e), e) for a, e in yf]
    if color: color = (_auto(*color), color[1])
    fields = [xf] + list(yf) + ([color] if color else [])
    enc = {"x": {"fieldName": xf[0], "scale": {"type": xscale}}}
    enc["x"]["displayName"] = xlabel or XNAMES.get(xf[0], "")
    if len(yf) == 1 and color is not None or len(yf) == 1:
        enc["y"] = {"fieldName": yf[0][0], "scale": {"type": "quantitative"}}
        if ylabel: enc["y"]["displayName"] = ylabel
    else:
        # one entry per series, each with its own display name. A displayName on the y encoding itself next to
        # `fields` made the editor draw a flat line with no axis, so series are named here and the axis keeps its default.
        enc["y"] = {"scale": {"type": "quantitative"},
                    "fields": [dict({"fieldName": a}, **({"displayName": snames[i]} if snames else {})) for i, (a, _) in enumerate(yf)]}
    if color:
        enc["color"] = {"fieldName": color[0], "displayName": CNAMES.get(color[0], ""),
                        "scale": {"type": "categorical", "mappings": _mappings(cmap)}}
    mark = {}
    if layout: mark["layout"] = layout
    if ycolors: mark["colors"] = [{"themeColorType": "visualizationColors", "position": c} for c in ycolors]
    spec = {"version": 3, "widgetType": kind, "encodings": enc, "frame": _frame(title, desc)}
    if mark: spec["mark"] = mark
    return {"widget": {"name": name, "queries": _q(ds, fields), "spec": spec}, "position": {"x": x, "y": y, "width": w, "height": h}}

def table(name, ds, title, cols, x, y, w, h):
    """cols = [(alias, expr, display[, type])]; type is string (default), integer, float or datetime. Rows are not aggregated."""
    fields = [(c[0], c[1]) for c in cols]
    ecols = []
    for i, c in enumerate(cols):
        t = c[3] if len(c) > 3 else "string"
        col = {"fieldName": c[0], "booleanValues": ["false", "true"], "imageUrlTemplate": "{{ @ }}", "imageTitleTemplate": "{{ @ }}",
               "imageWidth": "", "imageHeight": "", "linkUrlTemplate": "{{ @ }}", "linkTextTemplate": "{{ @ }}",
               "linkTitleTemplate": "{{ @ }}", "linkOpenInNewTab": True, "type": t, "displayAs": "number" if t in ("integer", "float") else t, "visible": True, "order": 100000 + i,
               "title": c[2], "allowSearch": True, "alignContent": "left" if t in ("string", "datetime") else "right",
               "allowHTML": False, "highlightLinks": False, "useMonospaceFont": False, "preserveWhitespace": False}
        if t == "datetime": col["dateTimeFormat"] = "YYYY-MM-DD"
        if t in ("integer", "float"): col["numberFormat"] = "0" if t == "integer" else "0.0"
        ecols.append(col)
    spec = {"version": 1, "widgetType": "table", "encodings": {"columns": ecols}, "invisibleColumns": [],
            "allowHTMLByDefault": False, "itemsPerPage": 25, "paginationSize": "default", "condensed": True,
            "withRowNumber": False, "frame": _frame(title)}
    return {"widget": {"name": name, "queries": _q(ds, fields, disagg=True), "spec": spec},
            "position": {"x": x, "y": y, "width": w, "height": h}}

def header(page_no, title, sub):
    """Same band on every page: title left, data-source note right."""
    return [text(f"hdr-{page_no}", [f"# {title}\n", f"{sub}\n"], 0, 0, 9, 2),
            text(f"note-{page_no}", ["**Demo data**\n", "Generated RRs showing the insights live data will give.\n"], 9, 0, 3, 2)]

# ---- pages ----------------------------------------------------------------------------------------
M = '`submitted_at`'
def overview():
    L = header(1, "Overview", "How much is moving through the release process, how long approval takes, and what is late.")
    L += [counter("k-total", "ds_rr", "COUNT(`rr_id`)", "Total RRs", 0, "Submitted RRs in the filter", "int"),
          counter("k-await", "ds_waiting", "COUNT(DISTINCT `rr_id`)", "Awaiting approval", 3, "Waiting on a team right now", "int"),
          counter("k-over", "ds_rr", "SUM(`overdue_n`)", "Overdue RRs", 6, "Past ETA and not yet live", "int"),
          counter("k-appr", "ds_rr", "AVG(`approval_days`)", "Avg approval time (days)", 9, "Submission to final approval", "d1")]
    L += [counter("k-due", "ds_rr", "SUM(`due_soon_n`)", "Due in 7 days", 0, "Not yet live, release date within a week", "int", y=5),
          counter("k-risk", "ds_rr", "SUM(`risk_n`)", "At risk", 3, "Due in 7 days and not yet approved", "int", y=5),
          counter("k-bug", "ds_bugfix", "COUNT(`rr_id`)", "Bug Fix RRs overdue", 6, "Past their ETA and not yet live", "int", y=5),
          counter("k-notlive", "ds_rr", "SUM(`notlive_n`)", "Not yet live", 9, "Approved or still in review", "int", y=5)]
    L += [chart("c-month", "bar", "ds_rr", "RRs submitted per month", 0, 8, 6, 7,
                ("m", 'DATE_TRUNC("MONTH", `submitted_at`)'), [("n", "COUNT(`rr_id`)")], ("t", "`type_label`"), TYPE_COLORS,
                layout="stack", xscale="temporal", ylabel="RRs", desc="By release type"),
          chart("c-trend", "line", "ds_rr", "Approval time trend (days)", 6, 8, 6, 7,
                ("m", 'DATE_TRUNC("MONTH", `approved_at`)'),
                [("median", "AVG(`approval_days`)"), ("p90", "MAX(`approval_days`)")],
                xscale="temporal", ylabel="Days", desc="Average and slowest RR, by month of final approval", ycolors=[5, 2],
                snames=["Average approval (days)", "Slowest (days)"]),
          chart("c-state", "bar", "ds_rr", "Where RRs stand", 0, 15, 6, 6,
                ("t", "`type_label`"), [("n", "COUNT(`rr_id`)")], ("s", "`state_label`"), STATE_COLORS, layout="stack",
                ylabel="RRs", desc="Completed, in progress, sent back"),
          chart("c-funnel", "bar", "ds_funnel", "Draft to submitted", 6, 15, 6, 6,
                ("m", 'DATE_TRUNC("MONTH", `month`)'), [("sub", "SUM(`rrs_submitted`)"), ("dr", "SUM(`rrs_still_draft`)")],
                xscale="temporal", layout="stack", ylabel="RRs", desc="Submitted vs still a draft", ycolors=[1, 5],
                snames=["Submitted", "Still a draft"]),
          chart("c-stage", "bar", "ds_waiting", "Awaiting approval, by stage", 0, 21, 4, 6,
                ("team", "`team`"), [("n", "COUNT(`rr_id`)")], ("tc", "`team`"), TEAM_COLORS, ylabel="RRs",
                desc="Which team each waiting RR is sitting with"),
          chart("c-vert", "bar", "ds_rr", "RRs by business vertical", 4, 21, 4, 6,
                ("v", "`business_vertical`"), [("n", "COUNT(`rr_id`)")], ("t", "`type_label`"), TYPE_COLORS, layout="stack",
                ylabel="RRs", desc="Click a bar to filter the whole page"),
          chart("c-plat", "bar", "ds_rr", "RRs by platform", 8, 21, 4, 6,
                ("p", "`platform`"), [("n", "COUNT(`rr_id`)")], ("t", "`type_label`"), TYPE_COLORS, layout="stack",
                ylabel="RRs", desc="Click a bar to filter the whole page"),
          chart("c-close", "bar", "ds_release", "How close to release", 0, 27, 6, 7,
                ("b", "`release_bucket`"), [("n", "COUNT(`rr_id`)")], ("rd", "`readiness`"), READY_COLORS, layout="stack",
                ylabel="RRs", desc="RRs not yet live, by days to the planned deployment date (the ETA if none is set)"),
          table("c-up", "ds_upcoming", "Releases coming up (next 30 days)", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"),
                ("rdt", "`release_date`", "Release date", "datetime"), ("dd", "`days_to_release`", "Days", "integer"),
                ("ds", "`date_source`", "Date from"), ("rd", "`readiness`", "Approval")], 6, 27, 6, 7),
          text("lists-hdr", ["## Who and what is behind the numbers\n", "Each list matches a tile above. Use the filters to narrow it.\n"], 0, 34, 12, 2),
          table("l-over", "ds_overdue", "Overdue RRs", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"), ("ow", "`owner_name`", "Owner"),
                ("wh", "`with_whom`", "Currently with"), ("eta", "`eta`", "ETA", "datetime"), ("od", "`days_overdue`", "Days overdue", "integer")], 0, 36, 6, 8),
          table("l-bug", "ds_bugfix", "Bug Fix RRs overdue", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"), ("ow", "`owner_name`", "Owner"),
                ("wh", "`with_whom`", "Currently with"), ("eta", "`eta`", "ETA", "datetime"), ("od", "`days_overdue`", "Days overdue", "integer")], 6, 36, 6, 8),
          table("l-risk", "ds_risk", "At risk: due in 7 days, not yet approved", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"),
                ("ow", "`owner_name`", "Owner"), ("wh", "`with_whom`", "Currently with"), ("rdt", "`release_date`", "Release date", "datetime"),
                ("dd", "`days_to_release`", "Days left", "integer")], 0, 44, 6, 8),
          table("l-await", "ds_waiting", "Awaiting approval, longest wait first", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"),
                ("ow", "`owner_name`", "Owner"), ("tm", "`team`", "Waiting on"), ("dw", "`days_waiting`", "Days waiting", "float"),
                ("dl", "`days_to_release`", "Days left", "integer")], 6, 44, 6, 8)]
    return L

BUCKET_COLORS = {"0-1 days": GOOD, "1-3 days": WARN, "3-7 days": SERIOUS, "7+ days": CRIT}

def teams():
    L = header(2, "Teams and queues", "Pick a team in Filters to see only its queue, waits and reviewers. Act on what is old, slow or overloaded.")
    L += [counter("t-wait", "ds_waiting", "COUNT(DISTINCT `rr_id`)", "Waiting on a team", 0, "RRs in review now", "int"),
          counter("t-old", "ds_waiting", "MAX(`days_waiting`)", "Oldest wait (days)", 3, "Chase this one first", "d1"),
          counter("t-beyond", "ds_waiting", "SUM(`beyond_n`)", "Beyond target", 6, "Past the 48 h target", "int"),
          counter("t-turn", "ds_rounds", "AVG(`hours_to_approval`)", "Avg review time (h)", 9, "Review start to approval", "d1")]
    L += [chart("t-queue", "bar", "ds_waiting", "Queue per team", 0, 5, 6, 7, ("team", "`team`"), [("n", "COUNT(`rr_id`)")],
                ("tc", "`team`"), TEAM_COLORS, ylabel="RRs waiting", desc="Where RRs are sitting. A tall bar means that team is the bottleneck"),
          chart("t-bucket", "bar", "ds_waiting", "How long they have waited", 6, 5, 6, 7, ("bucket", "`wait_bucket`"), [("n", "COUNT(`rr_id`)")],
                ("bc", "`wait_bucket`"), BUCKET_COLORS, ylabel="RRs waiting", desc="Orange and red bars are RRs waiting more than 3 days"),
          chart("t-turnbar", "bar", "ds_rounds", "Review time per team (hours)", 0, 12, 6, 6, ("team", "`team`"),
                [("h", "AVG(`hours_to_approval`)")], ("tc", "`team`"), TEAM_COLORS, ylabel="Avg hours", desc="Average, review start to approval"),
          chart("t-load", "bar", "ds_events", "Reviews completed per reviewer", 6, 12, 6, 6, ("reviewer", "`reviewer`"),
                [("n", "COUNT(`event_id`)")], ("tc", "`team`"), TEAM_COLORS, ylabel="Reviews",
                desc="Uneven bars mean uneven workload. Rebalance or add cover"),
          chart("t-handled", "bar", "ds_team_load", "Handled vs waiting, by team", 0, 18, 4, 6, ("team", "`team`"),
                [("n", "COUNT(`rr_id`)")], ("kd", "`kind`"), KIND_COLORS, layout="group", ylabel="RRs",
                desc="Reviews approved so far, next to RRs still waiting now"),
          chart("t-days", "bar", "ds_waiting", "Wait in days, by team", 4, 18, 4, 6, ("team", "`team`"),
                [("avg", "AVG(`days_waiting`)"), ("max", "MAX(`days_waiting`)")], layout="group", ylabel="Days",
                desc="Average and longest wait of the RRs waiting now", ycolors=[2, 5],
                snames=["Average wait (days)", "Longest wait (days)"]),
          chart("t-overdue", "bar", "ds_waiting", "Overdue RRs, by team holding them", 8, 18, 4, 6, ("team", "`team`"),
                [("n", "SUM(`overdue_n`)")], ("tc", "`team`"), TEAM_COLORS, ylabel="Overdue RRs",
                desc="Past their ETA, grouped by the team each RR is waiting with"),
          chart("t-beyond-team", "bar", "ds_waiting", "Past the 48 h target, by team", 8, 24, 4, 6, ("team", "`team`"),
                [("n", "SUM(`beyond_n`)")], ("tc", "`team`"), TEAM_COLORS, ylabel="RRs past target",
                desc="Which team the RRs waiting longer than the target are sitting with"),
          chart("t-thru", "line", "ds_rounds", "Approvals per week", 0, 24, 8, 6, ("w", 'DATE_TRUNC("WEEK", `stage_approved_at`)'),
                [("n", "SUM(`approved_n`)")], ("tc", "`team`"), TEAM_COLORS, xscale="temporal", ylabel="Stage approvals",
                desc="Throughput by team. A falling line before a rising queue is an early warning"),
          table("t-list", "ds_waiting", "RRs to chase, longest wait first", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"),
                ("tm", "`team`", "Waiting on"), ("dw", "`days_waiting`", "Days waiting", "float"), ("bf", "`beyond_flag`", "Past 48 h target"),
                ("eta", "`eta`", "ETA", "datetime"), ("dl", "`days_to_release`", "Days left", "integer"), ("ow", "`owner_name`", "Owner")], 0, 30, 12, 8)]
    return L

def quality():
    L = header(3, "Quality", "How often work comes back, where it comes back, and what slips after release.")
    L += [counter("q-clean", "ds_rr", "AVG(`clean_n`)", "Clean pass rate (RR)", 0,
                  "Share of RRs approved with no send-back", "pct"),
          counter("q-rework", "ds_rr", "AVG(`rework_n`)", "Rework rate", 3,
                  "Share of RRs sent back at least once", "pct"),
          counter("q-stale", "ds_rr", "SUM(`stale_n`)", "Stale RRs", 6, "Unfinished, no activity for 30 days", "int"),
          counter("q-escape", "ds_rr", "AVG(`escape_n`)", "Defect escape (proxy)", 9,
                  "Completed RRs later followed by a Bug Fix RR", "pct")]
    L += [chart("q-fta", "bar", "ds_rounds", "First-time approval by team", 0, 5, 6, 7, ("team", "`team`"),
                [("r", "AVG(`fta_pct`)")], ("tc", "`team`"), TEAM_COLORS,
                ylabel="First-time approval (%)", desc="Reviews approved without a send-back"),
          chart("q-sb", "bar", "ds_rounds", "Send-backs by team", 6, 5, 6, 7, ("team", "`team`"), [("n", "SUM(`send_backs`)")],
                ("tc", "`team`"), TEAM_COLORS, ylabel="Send-backs"),
          chart("q-trend", "line", "ds_rr", "Rework rate by month", 0, 12, 6, 6, ("m", 'DATE_TRUNC("MONTH", `submitted_at`)'),
                [("r", "AVG(`rework_pct`)")], xscale="temporal", ylabel="Rework rate (%)",
                ycolors=[4]),
          chart("q-slip", "bar", "ds_slips", "Why ETAs slipped", 6, 12, 6, 6, ("reason", "`slip_reason`"), [("n", "COUNT(`rr_id`)")],
                ylabel="RRs", desc="Reason given when the ETA was changed"),
          chart("q-late", "bar", "ds_slips", "Impact: average days late, by reason", 0, 18, 6, 6, ("reason", "`slip_reason`"),
                [("d", "AVG(`days_late`)")], ylabel="Days late",
                desc="Days past the ETA at go-live, or so far for RRs not yet live"),
          table("q-bug", "ds_bugfix", "Bug Fix RRs past their ETA", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"),
                ("ow", "`owner_name`", "Owner"), ("wh", "`with_whom`", "Currently with"), ("od", "`days_overdue`", "Days overdue", "integer")], 6, 18, 6, 6)]
    return L

def after():
    L = header(4, "After deployment", "From final approval to live, and the five follow-up steps until the RR is closed.")
    L += [counter("a-live", "ds_rr", "SUM(`live_n`)", "Went live", 0, "RRs deployed", "int"),
          counter("a-wait", "ds_rr", "AVG(`deployment_wait_days`)", "Avg wait for deployment (days)", 3, "Final approval to live", "d1"),
          counter("a-post", "ds_rr", "AVG(`post_deploy_days`)", "Avg time to close (days)", 6, "Live to closed", "d1"),
          counter("a-e2e", "ds_rr", "AVG(`end_to_end_days`)", "Avg end-to-end (days)", 9, "Submission to closed", "d1")]
    L += [chart("a-steps", "bar", "ds_deploy", "Time per follow-up step (hours)", 0, 5, 6, 7, ("step", "`step`"),
                [("h", "AVG(`duration_hours`)")], ("st", "`step`"), STEP_COLORS, ylabel="Avg hours"),
          chart("a-seg", "bar", "ds_rr", "End-to-end by month (days)", 6, 5, 6, 7, ("m", 'DATE_TRUNC("MONTH", `submitted_at`)'),
                [("ap", "AVG(`approval_days`)"), ("dw", "AVG(`deployment_wait_days`)"), ("pd", "AVG(`post_deploy_days`)")],
                xscale="temporal", layout="stack", ylabel="Days", desc="Approval, wait for deployment, post-deployment",
                ycolors=[1, 2, 3],
                snames=["Approval (days)", "Wait for deployment (days)", "Post-deployment (days)"]),
          chart("a-open", "bar", "ds_deploy", "RRs sitting in a follow-up step", 0, 12, 12, 6, ("step", "`step`"),
                [("n", "SUM(`notdone_n`)")], ("st", "`step`"), STEP_COLORS, ylabel="RRs not done",
                desc="RRs still waiting on each follow-up step")]
    return L

def detail():
    L = header(5, "RR detail", "Every submitted RR on one row. Use the filters to narrow, then search the table.")
    L += [counter("d-n", "ds_rr", "COUNT(`rr_id`)", "RRs shown", 0, None, "int"),
          counter("d-sb", "ds_rr", "SUM(`total_send_backs`)", "Send-backs", 3, None, "int"),
          counter("d-od", "ds_rr", "SUM(`overdue_n`)", "Overdue", 6, None, "int"),
          counter("d-open", "ds_rr", "SUM(`open_n`)", "Not completed", 9, None, "int")]
    L += [table("d-tbl", "ds_rr", "RRs", [("id", "`display_id`", "RR"), ("ti", "`title`", "Title"), ("ty", "`type_label`", "Type"),
                ("st", "`state_label`", "State"), ("ow", "`owner_name`", "Owner"), ("su", "`submitted_at`", "Submitted", "datetime"),
                ("eta", "`eta`", "ETA", "datetime"), ("rdt", "`release_date`", "Release date", "datetime"), ("dr", "`days_to_release`", "Days left", "integer"),
                ("od", "`days_overdue`", "Days overdue", "integer"), ("sb", "`total_send_backs`", "Send-backs", "integer"),
                ("ap", "ROUND(`approval_days`, 1)", "Approval days", "float"), ("e2e", "ROUND(`end_to_end_days`, 1)", "End-to-end days", "float"),
                ("vt", "`business_vertical`", "Vertical"), ("pf", "`platform`", "Platform")], 0, 5, 12, 14)]
    return L

def filters():
    L = []
    for i, (field, label, kind) in enumerate(FILTER_FIELDS):
        qs, enc = [], []
        for ds in FIELD_DS.get(field, FILTERED):
            qn = f"dashboards/{DASH}/datasets/{ds}_{field}"
            qs.append({"name": qn, "query": {"datasetName": ds, "fields": [
                _f(field, f"`{field}`"), _f(f"{field}_associativity", "COUNT_IF(`associative_filter_predicate_group`)")],
                "disaggregated": False}})
            enc.append({"fieldName": field, "queryName": qn})
        spec = {"version": 2, "widgetType": kind, "encodings": {"fields": enc}, "frame": _frame(label)}
        w = {"name": f"flt-{field}", "queries": qs, "spec": spec}
        L.append({"widget": w, "position": {"x": (i % 4) * 3, "y": (i // 4) * 2, "width": 3, "height": 2}})
    return L

def page(name, display, layout, kind="PAGE_TYPE_CANVAS"):
    return {"name": name, "displayName": display, "pageType": kind, "layout": layout}

ALL_PAGES = [page("overview", "Overview", overview()), page("teams", "Teams and queues", teams()),
             page("quality", "Quality", quality()), page("after", "After deployment", after()),
             page("detail", "RR detail", detail())]
MANAGER_PAGES = {"overview", "teams", "after"}
pages = [p for p in ALL_PAGES if VARIANT != "manager" or p["name"] in MANAGER_PAGES]

out = {
    "datasets": [{"name": k, "displayName": v[0], "queryLines": [v[1] + "\n"]} for k, v in DATASETS.items()],
    "pages": pages + [page("filters", "Filters", filters(), "PAGE_TYPE_GLOBAL_FILTERS")],
    "uiSettings": {"theme": {"widgetHeaderAlignment": "ALIGNMENT_UNSPECIFIED"}},
}
print(json.dumps(out, indent=1))
