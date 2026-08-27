# RR Portal — Scaling & Efficiency Audit

**Scope checked against code:** `server/db/client.ts`, `server/routes/rrs.ts`, `server/routes/auth.ts`, `rr-agent/app.py`, `rr-agent/graph.py`, `rr-agent/uc.py`, `.github/workflows/ci.yml`, `app.yml`, `databricks.yml`, `rr-agent/app.yaml`.

**Cross-referenced against:** `docs/SOLUTIONS_DESIGN.md` §§7–11, 14 and live Databricks documentation (checked August 2026). All §11/§14 risk-register items in `SOLUTIONS_DESIGN.md` are still accurate against current code — nothing there is stale except what's already flagged (CLAUDE.md's SQLite claim). Every Databricks-specific claim below was checked against current `docs.databricks.com` at review time; the one item that couldn't be independently verified is marked **Unverified**.

**Current traffic:** single-digit RRs, 7 users (per §11.2) — read every recommendation against that baseline, not against a hypothetical larger deployment.

## Scaling axes

Each finding is tagged with which axis it affects:

| Axis | What it means |
|---|---|
| **Throughput / latency** | Behavior under more concurrent users — more RRs, more active sessions, more open chat panels. |
| **Multi-replica correctness** | Whether running >1 instance of the Node backend or rr-agent would silently diverge or race. |
| **Cost / operational efficiency** | Warehouse sizing/auto-suspend, Model Serving scale-to-zero vs. provisioned throughput, redundant polling/round-trips. |

---

## Findings, prioritized

### 1. Warehouse cold-start budget doesn't match Databricks' current numbers
**Verdict:** Act now · **Axis:** throughput/latency, cost/ops
**Location:** `server/db/client.ts:22-72` (50s sync wait + 500ms poll loop, built to absorb cold start); `docs/SOLUTIONS_DESIGN.md` §11.3 states a 2–5 min cold start.

Verified against [docs.databricks.com/aws/en/compute/sql-warehouse/warehouse-types](https://docs.databricks.com/aws/en/compute/sql-warehouse/warehouse-types) — **Serverless** SQL warehouses cold-start in **2–6 seconds**; **Pro/Classic** take **~4 minutes**. The repo's documented "2–5 min" figure lines up almost exactly with Pro/Classic, not Serverless — a strong signal the warehouse behind `DATABRICKS_SQL_PATH` is currently Pro or Classic.

**Fix:** Confirm the warehouse type in the workspace admin console; switch to Serverless if it isn't already. This is a config change, not a code change, and it eliminates most of the reason the client-side retry-with-backoff (§11.3) and the 8s `dbReady` race in `server/routes/auth.ts:33-36` exist in the first place.

**Tradeoff:** None significant — Serverless is Databricks' own recommended fit for bursty/low-baseline request-response workloads like this app, and typically costs less than a classic warehouse for intermittent use because of faster auto-suspend. **Lowest-effort, highest-leverage item in this review — do this first.**

---

### 2. `POST /rrs` has no atomicity — a fix that wasn't previously available now exists
**Verdict:** Act now, gated behind #8 · **Axis:** throughput/latency (this is Risk **R3**, rated High)
**Location:** `server/routes/rrs.ts:114-150` (insert `rrs` → loop-insert `rr_members` → `initStages` loop-inserts `rr_approval_stages` → 2 notification inserts — 4+ independent round trips, no rollback on partial failure); same pattern in `PATCH /rrs/:id` (`:154-196`).

`docs/SOLUTIONS_DESIGN.md` §19 rejected transactions because "the Statements REST API has no multi-statement transaction context." That's still true for *interactive* `BEGIN TRANSACTION`/`COMMIT` (confirmed via [docs.databricks.com/aws/en/transactions](https://docs.databricks.com/aws/en/transactions/) — interactive transactions require a stateful JDBC/ODBC/Python-connector session, which the stateless REST API can't hold). **But** Databricks SQL also supports **non-interactive `BEGIN ATOMIC … END` compound statements**, explicitly designed to run atomically through the stateless Statement Execution API in one HTTP call ([docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-txn-begin-atomic](https://docs.databricks.com/aws/en/sql/language-manual/sql-ref-syntax-txn-begin-atomic)). It supports DML only (INSERT/UPDATE/DELETE/MERGE) — exactly what `POST /rrs`'s core write needs.

**Fix:** Build one `BEGIN ATOMIC INSERT INTO rrs …; INSERT INTO rr_members …; INSERT INTO rr_approval_stages …; END;` string with named parameters and send it as a single `runStatement()` call in `db/client.ts`, replacing the current sequential `await query(...)` chain for the RR+members+stages core write. Notifications can stay outside the atomic block (non-critical side effect).

**Tradeoff:** Requires DBR 18.0+ and **catalog commits enabled on all tables involved** — the current `initSchema()` (`db/client.ts:113-211`) creates tables with plain `CREATE TABLE IF NOT EXISTS` and no visible catalog-commits configuration, so this needs verifying against the actual Unity Catalog setup before relying on it in prod. Also adds compound-SQL string-building complexity. Worth doing given R3's "High" rating, but gate it behind #8 — this is exactly the kind of DB-layer change that shouldn't ship without a regression gate.

---

### 3. In-memory rate limiters / thread-ownership map — dormant today, will silently break under horizontal scaling
**Verdict:** Fix before scaling replicas · **Axis:** multi-replica correctness
**Location:** `rr-agent/app.py:62` (`_rate_buckets`), `:102` (`_threads`), `:107-115` (`_check_rate_limit`), `:129-138` (`_check_thread_access` — first-write-wins ownership); `server/routes/auth.ts:18-25` (`loginLimiter`, already self-flagged in-memory-only in a code comment).

Verified against [docs.databricks.com/aws/en/dev-tools/databricks-apps/horizontal-scaling](https://docs.databricks.com/aws/en/dev-tools/databricks-apps/horizontal-scaling) (also on [learn.microsoft.com](https://learn.microsoft.com/en-us/azure/databricks/dev-tools/databricks-apps/horizontal-scaling) for Azure): Databricks Apps now supports 1–5 instances behind one URL with cookie-based session affinity, but the docs explicitly warn: *"Don't store anything in instance-local state that you can't reconstruct or fetch from a durable store"* — affinity is best-effort and reassigns on deploys, crashes, and rebalancing. Neither `app.yml` nor `rr-agent/app.yaml` sets an instance count, so this app is presumably running at 1 instance today — **the risk is real but currently dormant.**

**Fix (when instance count > 1 is turned on):** Move both counters to a durable store. Since `rr-agent` already has the Lakebase/`AsyncPostgresSaver` pattern wired for LangGraph checkpoints when `DATABASE_URL` is set (R6 — currently *not* wired in prod), the natural move is a small `rate_limits`/`thread_owners` table in that **same** Lakebase instance rather than adding a new Redis dependency — Databricks has no first-party managed Redis-equivalent, and Lakebase is the documented pattern for exactly this kind of agent/app state ([docs.databricks.com/aws/en/oltp/projects/state-management](https://docs.databricks.com/aws/en/oltp/projects/state-management)).

**Tradeoff:** Adds a DB round-trip to every agent request instead of a dict lookup — fine at this traffic. **Actionable now regardless of load: don't flip either app's instance count above 1 until this ships** — that's a one-line config change that would silently break rate limiting and thread ownership.

---

### 4. `GET /rrs` — serial per-row round trips, no batching or pagination
**Verdict:** Partial fix now, rest deferred · **Axis:** throughput/latency
**Location:** `server/routes/rrs.ts:71-80` (`enrichRR`: 3 **sequential** `await`s per row — `membersForRR`, `stagesForRR`, `topsInfoForRR`, not even `Promise.all`'d against each other), `:99-102` (`GET /` parallelizes across rows via `Promise.all(rows.map(enrichRR))`, but each row's internal 3 calls are still serial).

No Databricks lever needed — this is a plain code fix. At today's 6 seed RRs it's ~19 round trips per `GET /rrs`, trivial. The ceiling is linear: every additional RR adds 3 more serial-per-row REST calls.

**Fix:** Two independent, low-risk changes:
- Parallelize the 3 awaits inside `enrichRR` with `Promise.all([...])` — free win, zero behavior change, worth doing opportunistically now.
- Batch across rows with `WHERE rr_id IN (...)` queries (3 total instead of 3×N) plus client-side grouping, cutting total round trips to a small constant regardless of RR count. Add pagination to `GET /rrs` only once the list is actually long enough to matter for a dashboard.

**Tradeoff:** The batching and pagination pieces add real code complexity for a problem that doesn't exist at 6 RRs — **correctly deferred per the documented §11.2 YAGNI stance.** Do the `Promise.all` fix now since it's nearly free; skip the rest until RR count is meaningfully larger than a handful.

---

### 5. Chat/notification polling — cost is negligible today, but the "SSE is blocked" rationale is now outdated
**Verdict:** Hold · **Axis:** cost/ops
**Location:** `src/hooks/useApprovals.ts:34,73` (5s polling), `src/hooks/useNotifications.ts:19` (10s), `src/hooks/useApprovalRequests.ts:94` (30s), `src/hooks/useCheckpoints.ts:16` (2s — but this hook only feeds the graph-driven agent UI which is orphaned/unrouted per §9.2/§15, so it's currently dead weight, not live cost).

`docs/SOLUTIONS_DESIGN.md` §19 rejected SSE because *"SSE would hit the same multi-instance gap as the rate limiter."* That reasoning is now partially outdated: Databricks Apps' horizontal-scaling session affinity (same doc cited in #3) is specifically documented for pinning per-connection state like a long-lived SSE stream to one instance. Affinity is still best-effort (reconnect can land elsewhere), so client-side resume logic would still be required — SSE isn't free, just no longer definitively blocked.

**Fix:** None needed right now. At 7 users with a handful of open panels, aggregate polling load is well under 1 req/s against the SQL Statements API — immaterial cost. If/when panel-count × concurrency grows enough to matter, SSE piggybacking on the already-built `/agents/stream` pattern (`server/routes/agents.ts`, `rr-agent/app.py` `stream_events`) is the natural next step now that there's a supportable multi-instance story for it.

**Tradeoff:** **Skip this until volume actually grows** — building SSE now would be exactly the over-engineering §11.2/§17.2 warn against.

---

### 6. Model Serving is already correctly sized — explicitly don't "fix" this
**Verdict:** Hold · **Axis:** cost/ops
**Location:** `rr-agent/app.yaml:17-18` (`DATABRICKS_MODEL=databricks-meta-llama-3-3-70b-instruct`, i.e. pay-per-token by naming convention; no provisioned-throughput config anywhere in the repo).

Verified via [docs.databricks.com/aws/en/machine-learning/foundation-model-apis/limits](https://docs.databricks.com/aws/en/machine-learning/foundation-model-apis/limits): pay-per-token endpoints scale to zero, and Llama 3.3 70B Instruct's own limit (360,000 QPH ≈ 100 QPS average) plus the workspace-wide 200 QPS cap are both orders of magnitude above anything 7 internal users generate. Provisioned throughput exists ([docs.databricks.com/.../deploy-prov-throughput-foundation-model-apis](https://docs.databricks.com/aws/en/machine-learning/foundation-model-apis/deploy-prov-throughput-foundation-model-apis)) but requires sizing to a measured peak and bills for reserved capacity whether used or not — the wrong tradeoff here.

**Fix:** None. Flagging explicitly so nobody "helps scale" by switching to provisioned throughput — that's over-engineering relative to current volume (§11.2/§17.2). Revisit only if usage-driven 429s are actually observed, which brings up the next finding: there's currently no way to observe that.

---

### 7. No metrics/alerting — the actual prerequisite for validating everything above
**Verdict:** Act now · **Axis:** cost/ops, and a prerequisite for measuring the throughput/latency claims in #1, #4, #5, #6 with real data instead of estimates.
**Location:** request logging is `hono/logger()` to stdout only; MLflow tracing exists but is disabled (`rr-agent/app.py:40` `enable_tracing()`, gated off via `rr-agent/app.yaml:19` `DISABLE_TRACING=1`), per a prior fix noted in §9.7 (synchronous trace export previously stalled async chat responses).

`docs/SOLUTIONS_DESIGN.md` §11.4 already calls this "the least mature dimension of the system — first place to invest." **Unverified:** whether MLflow's current tracing SDK still exports synchronously by default, or whether an async/batched exporter is now available that would resolve the original reason tracing got disabled — flagging this explicitly as unverified rather than asserting it's fixed.

**Fix:** Investigate whether re-enabling MLflow tracing with an async exporter is now viable before building any new scaling infrastructure — every "when volume grows" deferral above (#4's pagination, #5's SSE) needs this to know *when* that actually is.

**Tradeoff:** Low cost, high signal value — this is the one recommendation in the whole review that isn't "skip until volume grows," because it's how you'd find out volume grew.

---

### 8. CI's `test-backend` and `type-check` are non-blocking — enforcement gap for the riskiest fix here
**Verdict:** Act before #2 ships · **Axis:** not one of the three scaling axes directly, but it's the regression gate for #2 (the atomic-block rewrite touches exactly the DB write path R3 flags as high-risk).
**Location:** `.github/workflows/ci.yml:13` (`continue-on-error: true` on type-check), `:28` (same on test-backend, which needs a live warehouse per its own comment at `:24`).

Plain CI fix, no Databricks lever. Now that a live Databricks SQL Warehouse is confirmed reachable this session, the original excuse for `continue-on-error` may no longer hold if CI has the same credentials available.

**Fix:** Verify `DATABRICKS_HOST`/`TOKEN`/`SQL_PATH` exist as CI secrets (currently only `JWT_SECRET` is set for `test-backend` at `ci.yml:41`); if they can be added, flip `test-backend` to blocking, ideally with a short retry wrapper to absorb warehouse flakiness. Do this **before** merging #2's atomic-block rewrite, not after.

**Tradeoff:** Minimal — this is exactly what R7 already recommends; the only cost is CI runtime and secret provisioning.

---

## Highest-leverage next step

**Confirm the SQL Warehouse type behind `DATABRICKS_SQL_PATH` and switch it to Serverless if it isn't already** (#1). It's a single admin-console setting, directly verified against current Databricks docs (2–6s vs. ~4min cold start), and it improves both latency and cost simultaneously — the rare fix that isn't a tradeoff.

Everything else here — the atomic-block rewrite for R3, the Lakebase-backed rate limiter, SSE for chat — is real but correctly gated behind either "verify it's actually needed" (traffic is single-digit RRs and 7 users) or "ship the CI gate first." Don't reach for provisioned Model Serving throughput, a new caching layer, or SSE migration on this traffic — none of it is justified yet, and the project's own non-goals (§17.2: not multi-tenant, single workspace/schema, not a BPM engine) argue against building ahead of demonstrated need.

## Summary table

| # | Finding | Verdict | Axis |
|---|---|---|---|
| 1 | Warehouse cold-start budget mismatched | Act now | Latency, Cost |
| 2 | `POST /rrs` has no atomicity | Act now (gated behind #8) | Latency |
| 3 | In-memory rate limiter / thread ownership | Before scaling replicas | Multi-replica |
| 4 | `GET /rrs` serial round trips | Partial now | Latency |
| 5 | Chat/notification polling | Hold | Cost |
| 6 | Model Serving sizing | Hold | Cost |
| 7 | No metrics/alerting | Act now | Cost, prerequisite |
| 8 | CI non-blocking on backend tests | Act before #2 | Regression gate |
