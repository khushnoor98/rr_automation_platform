"""Demo-data generator for the RR dashboard. Writes ONLY to rr_analytics.bronze_seed (never to the live app or Bronze).

Each table mirrors a Bronze change-history table (`lb_<table>_history`) and holds 'insert' rows, so Silver can merge
it with the real history (rr_analytics.silver.*, flag `is_seed`). Drop the schema to remove all demo data:
    DROP SCHEMA rr_analytics.bronze_seed CASCADE

Reproducible: a fixed random seed and a fixed "now". The process rules follow server/routes/rrs.ts and deployments.ts
(three approval stages for every RR type; first stage reviewing at submission; next stage becomes reviewing when the
previous is approved, as a system event; a sent-back stage returns to reviewing by a reviewer; five post-deployment
steps). Every rate and duration below is an ASSUMPTION from docs/DASHBOARD_PROPOSAL.md section 6, to be replaced by
real values from the in-charge.

Run:  python seed.py [--dry-run]     then   python build_silver.py && python dbsql.py --file silver.sql
"""
import math, random, sys, uuid
from datetime import datetime, timedelta, date
from dbsql import run

SEED = 20261016
NOW = datetime(2026, 10, 16, 12, 0, 0)       # fixed so the same data comes out every time
DAYS = 365
N_FIRST_PASS = 205       # normal + minor RRs submitted; bug fixes are added on top (about 10% of all submitted)
N_DRAFTS = 80            # created but never submitted (draft funnel)
BUG_SHARE = 0.10
rnd = random.Random(SEED)

# ---- assumptions (medians in business days, sigma of the log-normal) --------------------------------------------
STAGES = ["rr-team", "privacy", "tops"]
DWELL = {"rr-team": 1.5, "privacy": 1.0, "tops": 2.0}
SIGMA = 0.8               # wide spread: most reviews are quick, some take much longer
P_REVISE = {"rr-team": 0.12, "privacy": 0.06, "tops": 0.04}
TYPE_DWELL = {"normal": 1.2, "minor": 0.85, "bug-fix": 0.7}
TYPE_REVISE = {"normal": 1.2, "minor": 0.8, "bug-fix": 0.7}
FIX_MEDIAN = 1.5          # business days for the author to fix a send-back
P_REPEAT_REVISE = 0.25
P_STUCK = 0.03            # abandoned: one stage that nobody ever decides (these become the stale RRs)
P_SENT_BACK_WAITING = 0.03   # sent back and the author never returns it
BACKLOG_MONTH_OFFSET = 4  # Privacy backlog: stages starting in this month (months before NOW) take 3x as long
FOLLOWUP = [("pipeline_verification", 1.0, "rr-team"), ("entity_linking", 2.0, "data-engineer"),
            ("catalog_data_dictionary", 2.0, "pdm"), ("validation", 1.0, "rr-team"), ("close", 0.5, "rr-team")]

# ---- people -------------------------------------------------------------------------------------------------------
def mk_users():
    spec = [("developer", 12), ("pdm", 4), ("rr-team", 4), ("privacy", 3), ("tops", 3), ("rr-manager", 2), ("data-engineer", 1)]
    users = []
    for role, n in spec:
        for i in range(1, n + 1):
            users.append({"id": uuid.UUID(int=rnd.getrandbits(128)), "role": role,
                          "username": f"demo.{role}.{i:02d}", "name": f"Demo {role.title()} {i:02d}"})
    return users
USERS = mk_users()
BY_ROLE = {}
for u in USERS: BY_ROLE.setdefault(u["role"], []).append(u)
WEIGHTS = {"rr-team": [0.35, 0.30, 0.20, 0.15], "privacy": [0.5, 0.3, 0.2], "tops": [0.4, 0.35, 0.25]}
def pick(role): return rnd.choices(BY_ROLE[role], WEIGHTS[role])[0] if role in WEIGHTS else rnd.choice(BY_ROLE[role])
def uid(): return uuid.UUID(int=rnd.getrandbits(128))

# ---- time helpers -------------------------------------------------------------------------------------------------
def is_bd(d): return d.weekday() < 5
def add_bd(dt, days):
    """Advance dt by `days` business days (fractions of a day move the clock; weekends are skipped)."""
    whole = int(days); frac = days - whole
    d = dt
    while whole > 0:
        d += timedelta(days=1)
        if is_bd(d): whole -= 1
    d += timedelta(hours=frac * 9)
    while not is_bd(d): d += timedelta(days=1)
    return d
def lognorm(median, sigma=SIGMA): return rnd.lognormvariate(math.log(median), sigma)
def months_before_now(dt): return (NOW.year - dt.year) * 12 + (NOW.month - dt.month)

def submit_times(n):
    """Weekday submission times over the last year: growing volume, a bump near month end."""
    cands, weights = [], []
    for i in range(DAYS):
        d = NOW - timedelta(days=i + 1)
        if not is_bd(d): continue
        w = 0.6 + 0.8 * (1 - i / DAYS)                                # volume grows over the year
        if (d + timedelta(days=5)).month != d.month: w *= 1.5         # last days of the month are busier
        cands.append(d.replace(hour=0)); weights.append(w)
    days = rnd.choices(cands, weights, k=n)
    return sorted(d + timedelta(hours=rnd.uniform(9, 17.5)) for d in days)

# ---- RR simulation ------------------------------------------------------------------------------------------------
VERTICALS = ["retail", "corporate", "institutional", "wealth", "insurance", "other"]
PLATFORMS = ["web", "mobile", "api", "backend", "infrastructure", "other"]
AREAS = ["Data\\Ingestion", "Data\\Serving", "Data\\Platform", "Analytics\\Reporting", "Analytics\\ML", "Risk\\Compliance"]
NOUNS = ["customer table", "ledger feed", "risk report", "kafka topic", "reconciliation job", "dashboard dataset", "audit pipeline",
         "consent flags", "transaction mart", "alert rules", "fraud features", "billing export"]
VERBS = ["Add columns to", "Fix duplicates in", "Backfill", "Migrate", "Tune", "Rename fields in", "Retire", "Reprocess"]
ETA_REASONS = ["Dependency slipped", "Test environment unavailable", "Scope change", "Approval delay", "Resource constraint"]

def simulate(rr_type, submit_at, created_at, owner, use_case, parent=None, backlog=None):
    ev, stage_rows = [], {}                      # transitions, final stage state
    rr = {"id": uid(), "type": rr_type, "created_at": created_at, "submit_at": submit_at, "owner": owner,
          "use_case": use_case, "parent": parent, "completed_at": None, "state": "in_progress"}
    stuck_stage = rnd.choice(STAGES) if rnd.random() < P_STUCK else None
    waiting_after_revise = rnd.random() < P_SENT_BACK_WAITING
    sbw_stage = rnd.choice(STAGES) if waiting_after_revise else None
    for i, s in enumerate(STAGES):                           # initial rows, as initStages writes them (system events)
        st = "reviewing" if i == 0 else "pending"
        ev.append((s, None, st, None, submit_at, None)); stage_rows[s] = {"status": st, "at": submit_at, "by": None, "seq": i}
    t = submit_at; done = True
    for i, s in enumerate(STAGES):
        reviewer = pick(s); p_rev = P_REVISE[s] * TYPE_REVISE[rr_type]; first_round = True
        while True:
            dwell = lognorm(DWELL[s] * TYPE_DWELL[rr_type])
            if backlog is not None and s == "privacy" and months_before_now(t) == backlog: dwell *= 3
            if stuck_stage == s: dwell = 3000                 # ~12 years of business days: never decided
            d = add_bd(t, dwell)
            if d > NOW: done = False; break                   # still waiting for this decision
            forced = first_round and sbw_stage == s          # the 'sent back and waiting' group always gets a send-back here
            if forced or rnd.random() < (p_rev if first_round else P_REPEAT_REVISE):
                ev.append((s, "reviewing", "revise", '{"note":"demo send-back"}', d, reviewer))
                stage_rows[s].update(status="revise", at=d, by=reviewer)
                fix = 3000 if sbw_stage == s else lognorm(FIX_MEDIAN)
                d2 = add_bd(d, fix)
                if d2 > NOW: done = False; break              # sent back, author has not returned it yet
                ev.append((s, "revise", "reviewing", None, d2, reviewer))
                stage_rows[s].update(status="reviewing", at=d2, by=reviewer)
                t = d2; first_round = False
                continue
            ev.append((s, "reviewing", "approved", None, d, reviewer))
            stage_rows[s].update(status="approved", at=d, by=reviewer)
            if i + 1 < len(STAGES):                           # advanceNextStage: system event, same moment
                n = STAGES[i + 1]
                ev.append((n, "pending", "reviewing", None, d, None)); stage_rows[n].update(status="reviewing", at=d, by=None)
            t = d
            break
        if not done: break
    statuses = [stage_rows[s]["status"] for s in STAGES]
    if all(x == "approved" for x in statuses): rr["state"] = "completed"; rr["completed_at"] = t
    elif "revise" in statuses: rr["state"] = "rejected"
    else: rr["state"] = "in_progress"
    rr["events"], rr["stages"] = ev, stage_rows
    return rr

def deployment(rr):
    """Post-deployment: live tracker + five follow-up steps (deployments.ts). Returns None if not yet deployed."""
    days_ago = (NOW - rr["completed_at"]).days
    if rnd.random() > (0.95 if days_ago > 30 else 0.70): return None
    tops_user = rr["stages"]["tops"]["by"]
    live = add_bd(rr["completed_at"], lognorm(1.0, 0.7))
    if live > NOW: return None
    dep = {"live_at": live, "retired_at": None, "tops_user": tops_user, "steps": [], "trans": []}
    if rnd.random() < 0.05:
        r = live + timedelta(days=rnd.uniform(60, 200))
        if r < NOW: dep["retired_at"] = r
    actor_for = {"rr-team": pick("rr-team"), "data-engineer": BY_ROLE["data-engineer"][0], "pdm": rr["pdm"]}
    t = live
    dep["trans"].append((FOLLOWUP[0][0], None, "in_progress", "marked deployed", live, tops_user))
    for k, (sid, med, role) in enumerate(FOLLOWUP):
        actor = actor_for[role]
        finish = add_bd(t, lognorm(med, SIGMA))
        if finish > NOW:
            dep["steps"].append((sid, "in_progress", k, t, actor)); break
        dep["steps"].append((sid, "done", k, finish, actor))
        dep["trans"].append((sid, "in_progress", "done", "completed", finish, actor))
        if k + 1 < len(FOLLOWUP):
            dep["trans"].append((FOLLOWUP[k + 1][0], "pending", "in_progress", "previous stage done", finish, actor))
            t = finish
    for k in range(len(dep["steps"]), len(FOLLOWUP)):
        dep["steps"].append((FOLLOWUP[k][0], "pending", k, live, tops_user))
    return dep

def build():
    use_cases = []
    for i in range(1, 31):
        use_cases.append({"id": uid(), "number": f"DEMO-UC-{i:03d}", "title": f"Demo use case {i}", "vertical": rnd.choice(VERTICALS),
                          "platform": rnd.choice(PLATFORMS), "priority": rnd.choice(["high", "medium", "low"]),
                          "created_by": rnd.choice(BY_ROLE["developer"])["id"],
                          "created_at": NOW - timedelta(days=rnd.uniform(40, 400))})
    backlog = BACKLOG_MONTH_OFFSET
    rrs = []
    for st in submit_times(N_FIRST_PASS):
        rr_type = rnd.choices(["normal", "minor"], [0.62, 0.28])[0]
        created = st - timedelta(days=lognorm(2.0, 0.7))
        owner = rnd.choice(BY_ROLE["developer"]); uc = rnd.choice(use_cases)
        rr = simulate(rr_type, st, created, owner, uc, backlog=backlog)
        rr["pdm"] = rnd.choice(BY_ROLE["pdm"]); rr["lead"] = rnd.choice(BY_ROLE["developer"])
        rrs.append(rr)
    # bug fixes: each is linked to a distinct completed earlier RR, 3 to 40 days after it completed
    completed = [r for r in rrs if r["state"] == "completed" and (NOW - r["completed_at"]).days >= 5]
    rnd.shuffle(completed)
    n_bug = round(N_FIRST_PASS * BUG_SHARE / (1 - BUG_SHARE))
    for parent in completed[:n_bug]:
        st = add_bd(parent["completed_at"], rnd.uniform(3, 40))
        if st > NOW - timedelta(days=1): st = NOW - timedelta(days=1, hours=rnd.uniform(0, 6))
        created = st - timedelta(days=lognorm(1.0, 0.7))
        rr = simulate("bug-fix", st, created, parent["owner"], parent["use_case"], parent=parent, backlog=backlog)
        rr["pdm"] = parent["pdm"]; rr["lead"] = parent["lead"]
        rrs.append(rr)
    rrs.sort(key=lambda r: r["submit_at"])
    for n, rr in enumerate(rrs, 1): rr["display_id"] = f"DEMO-RR-{n:04d}"
    for rr in rrs: rr["dep"] = deployment(rr) if rr["state"] == "completed" else None
    drafts = []
    for _ in range(N_DRAFTS):
        c = NOW - timedelta(days=rnd.uniform(1, DAYS))
        drafts.append({"id": uid(), "type": rnd.choices(["normal", "minor", "bug-fix"], [0.62, 0.28, 0.10])[0], "created_at": c,
                       "edited_at": c + timedelta(days=rnd.uniform(0, 3)), "owner": rnd.choice(BY_ROLE["developer"]),
                       "pdm": rnd.choice(BY_ROLE["pdm"]), "lead": rnd.choice(BY_ROLE["developer"]), "use_case": rnd.choice(use_cases)})
    return use_cases, rrs, drafts

# ---- row construction (column names must match the Bronze tables) --------------------------------------------------
def tables(use_cases, rrs, drafts):
    T = {k: [] for k in ["users", "use_cases", "rrs", "rr_current_state", "rr_approval_stages", "rr_stage_transitions",
                         "rr_members", "rr_use_case_link", "rr_deployment_stages", "rr_deployment_transitions", "rr_live_tracker",
                         "tops_deployment_info"]}
    for u in USERS: T["users"].append({"id": u["id"], "username": u["username"], "role": u["role"], "name": u["name"]})
    for c in use_cases:
        T["use_cases"].append({"id": c["id"], "use_case_number": c["number"], "title": c["title"], "business_vertical": c["vertical"],
                               "platform": c["platform"], "priority": c["priority"], "created_by": c["created_by"], "created_at": c["created_at"]})
    def members(rr_id, r):
        for role, user in (("developer", r["owner"]), ("lead", r["lead"]), ("pdm", r["pdm"])):
            T["rr_members"].append({"id": uid(), "rr_id": rr_id, "role": role, "user_id": user["id"]})
    for r in rrs:
        sub = r["submit_at"]
        eta_d = (sub + timedelta(days=rnd.uniform(7, 30))).date(); reason = None
        if rnd.random() < 0.25: eta_d += timedelta(days=int(rnd.uniform(3, 14))); reason = rnd.choice(ETA_REASONS)
        big = {"normal": 24, "minor": 8, "bug-fix": 6}[r["type"]]
        est = round(lognorm(big, 0.5)); est_r = round(lognorm(big / 5, 0.4))
        has_actual = r["state"] == "completed" and rnd.random() < 0.6
        dep_type = rnd.choices(["automated", "hybrid", "manual"], [0.5, 0.35, 0.15])[0]
        T["rrs"].append({
            "id": r["id"], "display_id": r["display_id"], "title": f"Demo: {rnd.choice(VERBS)} {rnd.choice(NOUNS)}", "rr_type": r["type"],
            "status": r["state"], "area_path": rnd.choice(AREAS), "iteration": f"Sprint {rnd.randint(1, 26)}",
            "deployment_type": dep_type, "deployment_reasoning": None if dep_type == "automated" else "Needs manual steps (demo)",
            "business_vertical": r["use_case"]["vertical"], "platform": r["use_case"]["platform"], "eta": eta_d, "eta_change_reason": reason,
            "est_dev_effort_hours": est, "est_release_effort_hours": est_r,
            "actual_dev_effort_hours": round(est * lognorm(1.1, 0.3)) if has_actual else None,
            "actual_release_effort_hours": round(est_r * lognorm(1.1, 0.3)) if has_actual else None,
            "parent_rr_id": r["parent"]["id"] if r["parent"] else None,
            "regularised_by_tops": rnd.random() < 0.04, "infosec_approval": rnd.choices(["approved", "not_required", "pending"], [0.7, 0.2, 0.1])[0],
            "created_by": r["owner"]["id"], "created_at": r["created_at"], "last_edited_by": r["owner"]["id"], "last_edited_at": sub})
        T["rr_current_state"].append({"rr_id": r["id"], "state": r["state"], "updated_at": max(e[4] for e in r["events"])})
        members(r["id"], r)
        T["rr_use_case_link"].append({"rr_id": r["id"], "use_case_number": r["use_case"]["number"], "linked_by": r["owner"]["id"], "linked_at": r["created_at"]})
        for s, row in r["stages"].items():
            T["rr_approval_stages"].append({"rr_id": r["id"], "stage_id": s, "status": row["status"], "seq": row["seq"],
                                            "updated_by": row["by"]["id"] if row["by"] else None, "updated_at": row["at"]})
        for s, frm, to, detail, at, actor in r["events"]:
            T["rr_stage_transitions"].append({"id": uid(), "rr_id": r["id"], "stage_id": s, "from_status": frm, "to_status": to,
                                              "detail": detail, "actor_id": actor["id"] if actor else None, "created_at": at})
        dep = r["dep"]
        if dep:
            T["rr_live_tracker"].append({"id": uid(), "rr_id": r["id"], "status": "retired" if dep["retired_at"] else "live",
                                         "went_live_at": dep["live_at"], "retired_at": dep["retired_at"]})
            for sid, status, seq, at, actor in dep["steps"]:
                T["rr_deployment_stages"].append({"rr_id": r["id"], "stage_id": sid, "status": status, "seq": seq,
                                                  "updated_by": actor["id"] if actor else None, "updated_at": at})
            for sid, frm, to, detail, at, actor in dep["trans"]:
                T["rr_deployment_transitions"].append({"id": uid(), "rr_id": r["id"], "stage_id": sid, "from_status": frm, "to_status": to,
                                                       "detail": detail, "actor_id": actor["id"] if actor else None, "created_at": at})
    # TOPs deployment details (CR number, executor, planned deployment date): filled once an RR reaches TOPs. Drawn from a
    # generator of its own, so adding this table does not move any number the rest of the demo data already produced.
    cr_n = 0
    for r in rrs:
        tops = r["stages"]["tops"]["status"]
        if tops not in ("reviewing", "approved", "revise"): continue
        g = random.Random(f"{SEED}-tops-{r['id']}")
        if r["state"] == "completed": planned = r["completed_at"].date() + timedelta(days=g.randint(1, 7))
        else: planned = NOW.date() + timedelta(days=g.randint(-4, 21))     # still in TOPs: some due soon, some already past
        cr_n += 1
        T["tops_deployment_info"].append({"rr_id": r["id"], "cr_number": f"DEMO-CR-{cr_n:04d}",
                                          "cr_executor": g.choice(["Ops Team", "Release Ops", "Platform Ops"]),
                                          "cr_presentation_date": (planned - timedelta(days=g.randint(2, 5))).isoformat(),
                                          "planned_deployment": planned.isoformat()})
    for d in drafts:
        T["rrs"].append({"id": d["id"], "display_id": None, "title": "Demo draft", "rr_type": d["type"], "status": "draft",
                         "business_vertical": d["use_case"]["vertical"], "platform": d["use_case"]["platform"],
                         "created_by": d["owner"]["id"], "created_at": d["created_at"], "last_edited_by": d["owner"]["id"], "last_edited_at": d["edited_at"]})
        T["rr_current_state"].append({"rr_id": d["id"], "state": "draft", "updated_at": d["edited_at"]})
        members(d["id"], d)
    return T

# ---- writing ------------------------------------------------------------------------------------------------------
def lit(v, typ):
    if v is None: return "NULL"
    if typ == "BINARY": return f"unhex('{v.hex}')"
    if typ == "STRING": return "'" + str(v).replace("\\", "\\\\").replace("'", "''") + "'"
    if typ == "BOOLEAN": return "true" if v else "false"
    if typ == "DATE": return f"date'{v:%Y-%m-%d}'"
    if typ in ("TIMESTAMP", "TIMESTAMP_NTZ"): return f"timestamp'{v:%Y-%m-%d %H:%M:%S}'"
    return str(v)       # numbers

def write(T, only=None):
    run("CREATE SCHEMA IF NOT EXISTS rr_analytics.bronze_seed COMMENT 'DEMO DATA ONLY: synthetic RR history for dashboard development (analytics/seed.py). Drop to remove.'")
    lsn = 1
    for name, rows in T.items():
        if only and name != only: continue
        full = f"rr_analytics.bronze_seed.lb_{name}_history"
        run(f"CREATE OR REPLACE TABLE {full} AS SELECT * FROM rr_analytics.bronze.lb_{name}_history WHERE 1 = 0")
        _, cols = run(f"SELECT column_name, data_type FROM rr_analytics.information_schema.columns WHERE table_schema='bronze' AND table_name='lb_{name}_history' ORDER BY ordinal_position")
        colnames = [c for c, _ in cols]; types = dict(cols)
        stamped = sorted(rows, key=lambda r: r.get("created_at") or r.get("updated_at") or r.get("went_live_at") or NOW)
        for i in range(0, len(stamped), 250):
            vals = []
            for r in stamped[i:i + 250]:
                when = r.get("created_at") or r.get("updated_at") or r.get("went_live_at") or NOW
                row = dict(r); row.update({"_pg_change_type": "insert", "_pg_lsn": lsn, "_pg_xid": lsn, "_timestamp": when, "_sort_by": lsn}); lsn += 1
                vals.append("(" + ", ".join(lit(row.get(c), types[c]) for c in colnames) + ")")
            run(f"INSERT INTO {full} ({', '.join(colnames)}) VALUES\n" + ",\n".join(vals))
        print(f"{name}: {len(rows)} rows")

def summary(rrs, drafts):
    from collections import Counter
    c = Counter(r["state"] for r in rrs); t = Counter(r["type"] for r in rrs)
    revs = sum(1 for r in rrs if any(e[2] == "revise" for e in r["events"]))
    deps = sum(1 for r in rrs if r["dep"])
    print(f"submitted {len(rrs)} (types {dict(t)}), drafts {len(drafts)}, states {dict(c)}")
    print(f"RRs with a send-back: {revs} ({100 * revs / len(rrs):.0f}%), deployed: {deps} of {c['completed']} completed")

if __name__ == "__main__":
    uc, rrs, drafts = build()
    summary(rrs, drafts)
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None   # rewrite just one table
    if "--dry-run" not in sys.argv: write(tables(uc, rrs, drafts), only)
