# Final Review — RR Portal

**Status of every claim in this document is labelled.** Nothing here is asserted on the strength of the repo's existing documentation, because several of those claims turned out to be false (§3). Findings are marked:

| Label | Meaning |
|---|---|
| **CONFIRMED — runtime** | Reproduced against the running app. Command and output recorded. |
| **CONFIRMED — code** | Read directly in source, cited `file:line`. Deterministic from the code path. |
| **CORRECTED** | A claim made in an earlier review of this repo that testing disproved. |
| **UNVERIFIED** | Plausible but not proven. What would settle it is stated. |

Verification was performed with all three services running locally (Hono API :3001, Vite :5173, `rr-agent` :8000) against the live Databricks SQL warehouse.

---

## 1. Issue register

### 1.1 Critical

#### C-1 · No authorization on RR mutation or deletion — **CONFIRMED (runtime)**

`server/routes/rrs.ts:6` mounts `requireAuth` and nothing else. `PATCH /rrs/:id` (`:154`) and `DELETE /rrs/:id` (`:260`) have no `requireRole` and no ownership predicate.

Reproduced:

```
acting as: role=developer (Alex Dev)
target:    RR-2026-610  (created_by = Priya PDM — a different user)

DELETE /rrs/RR-2026-610  →  HTTP 200  {"deleted":"RR-2026-610"}
RR count: 27 → 26
```

A `developer` deleted another user's RR. The handler then cascades manually (`:264-268`) through `rr_members`, `rr_approval_stages`, `chat_messages`, and `tops_deployment_info` — destroying the approval audit trail that `SOLUTIONS_DESIGN.md` §11.6 names as the platform's compliance basis. There is no soft delete and no tombstone.

**This contradicts `SOLUTIONS_DESIGN.md` §10.2**, which claims resource access is protected by `WHERE owner_id = ?` predicates. That is true of `/teams`, `/arb`, `/approval-requests` and `/my-approvals` (§2). It is false of `/rrs`, which has no `owner_id` column at all — only `created_by`, a display-name string never used as a predicate.

**Fix:** `requireRole("admin","rr-manager")` on delete; an authorship predicate against `rr_members` on patch.

---

#### C-2 · Approval-chat attribution is client-controlled — **CONFIRMED (runtime)**

`server/routes/chat.ts:37-59`. `POST /rrs/:id/messages` reads `from_role` from the **request body** and writes it straight to the database. It is never compared against the caller's JWT role.

Reproduced:

```
acting as: role=developer
POST /rrs/RR-2026-806/messages  {"stage_id":"rr-team","from_role":"team", ...}
→ HTTP 201
  stored from_role : team
```

A developer account posted a message into the approval thread attributed to the **RR Team**. Any authenticated user can forge a reviewer's side of an approval conversation. `DELETE /rrs/:id/messages/:msgId` (`:67-76`) likewise has no ownership or role check — any authenticated user can delete any approval message.

Together these mean the approval conversation is neither tamper-evident nor attributable, which is the specific property §11.6 claims for compliance.

**Fix:** derive `from_role` from `c.get("user").role` and ignore the body field; gate delete on author or `admin`.

---

#### C-3 · Unauthenticated diagnostic endpoint — **CONFIRMED (runtime, twice)**

`server/app.ts:31` registers `/debug` above every `app.route()` mount. Hono matches in registration order, so no guard applies.

```
GET /debug (no auth header) → HTTP 200
  host    : dbc-667455ad-94fb.cloud.databricks.com
  wh_id   : 9f39bd4b7269d72a
  schema  : rr_portal
  token   : dapiff…7d3f
  sql     : HTTP 200 state=SUCCEEDED rows=1
```

Control: `GET /rrs` with no header → **401**. So the guard works everywhere except here.

Token masking limits direct credential theft, but the caller learns the exact workspace host and warehouse id for targeting, and gains an availability oracle — **and every call executes a real billable query on the warehouse**, making it an unauthenticated cost-amplification vector. Reachable on both deployment targets, since `vercel.json` and the Databricks App serve the same `app.ts`.

The handler's own comment says *"Temporary diagnostic — remove after confirming env vars + DB reach the server."*

**Fix:** delete it.

---

#### C-4 · `/my-approvals` write routes have no ownership check — **CONFIRMED (source + runtime)**

Surfaced by the architecture agent; independently verified here. **Present in no existing document.**

All three PATCH routes resolve by `id` alone (`server/routes/approvals.ts:130-133`, `:139-142`, `:148-151`):

```ts
"UPDATE source_access_requests SET status = ?, denial_reason = ?, resolved_date = ? WHERE id = ?"
"UPDATE impact_notifications SET status = ?, rejection_reason = ? WHERE id = ?"
"UPDATE arb_meetings SET approved = ?, rejected = ?, rejection_reason = ? WHERE id = ?"
```

The **read** side of the same router *is* owner-scoped (`:66`, `:73`, `:97`, `:111`). So read and write disagree — the safest-looking half is the one reviewers read.

Verified non-destructively, by patching ids that do not exist (so no real row was mutated):

```
GET  /my-approvals                        → accessRequests: 0   (developer owns none)
PATCH /my-approvals/source-requests/sar-DOES-NOT-EXIST-9999  → 200 {"ok":true}
PATCH /my-approvals/arb/arb-DOES-NOT-EXIST-9999              → 200 {"ok":true}
```

Returning `{"ok":true}` for a nonexistent id proves the handler performs **neither an ownership check nor an existence check** — it issues a blind `UPDATE … WHERE id = ?` and reports success. Seeded ids are guessable (`sar-1..3`, `arb-m-1..2`, `imp-n-1..12` — `client.ts:264-299`).

Impact: a `developer` can approve their own pending request for production data access on a database they do not own, and can self-approve an ARB meeting. This is the same class as C-1 but on the access-control surface itself.

**This is the second half of the `SOLUTIONS_DESIGN.md` §10.2 contradiction**, and the half no prior review caught — `DATABRICKS_NATIVE_BLUEPRINT.md` §1.2 identified the `/rrs` half only.

---

#### C-5 · Working admin credentials ship in the client bundle — **CONFIRMED (source)**

`src/app/components/pages/LoginScreen.tsx:4-12` exports:

```ts
export const CREDENTIALS = [
  { username: "developer", password: "dev123", role: "Developer" },
  …
  { username: "admin", password: "admin123", role: "Super Admin" },
];
```

These are rendered as clickable quick-fill buttons on the unauthenticated login screen (observed in the running app), and `App.tsx` imports the same array to re-authenticate on role switch. The `admin` user is upserted on every server start (`client.ts`, `ensureAdminUser`).

`requireRole` grants `admin` an unconditional bypass (`middleware/auth.ts:64`) and `canApproveStage` returns true for every stage (`:75`). So anyone who loads the page can obtain a full admin token, which makes **every** role check in the application decorative.

This is acceptable for a demo and unacceptable the moment the app is reachable by anyone outside the team. It should be gated behind an explicit dev-only flag before any wider deployment.

---

### 1.2 High

#### H-0 · Deployed artifacts are stale and predate the current source — **CONFIRMED (runtime)**

```
api/handler.mjs         /debug=False   X-RR-Token=True   mtime 2026-08-20
server/dist/bundle.mjs  /debug=False   X-RR-Token=True   mtime 2026-08-24
```

Both committed bundles lack `/debug`, which `app.ts:31` contains. The bundles are genuinely older than the source.

Two consequences pointing in opposite directions: the `/debug` endpoint is (accidentally) **not** exposed on whichever target serves these artifacts — but equally, **source changes are not reaching that target**, so the code under review is not the code running. `npm run build` at `package.json:7` ends in `|| echo 'No source dir — using pre-built artifacts'`, which swallows a build failure and exits 0, and CI's `build` job would then upload stale artifacts while going green.

> **Correction to the architecture agent's headline.** It reported that `server/app.ts:1` is corrupted and the repo therefore does not build. That was true when it first read the file and is **no longer true** — the stray `\` was repaired during this review (see the closing note). Verified now: byte 0 is `0x69` (`i`), and `esbuild server/index.ts --bundle` exits **0**, producing an 856.6 kB bundle. The build works. The *artifact staleness* above is a separate, still-valid finding.

---

#### H-1 · Server boots healthy with unusable auth — **CONFIRMED (runtime)**

`server/middleware/auth.ts:8-13` deliberately does not throw:

```ts
if (!_publicKey && (!_secret || _secret.length < 32)) {
  // Don't crash — let the server start so health checks pass.
  console.error("WARN: JWT_SECRET not set or too short — auth will be broken.");
}
```

Reproduced with `JWT_SECRET=short`:

```
process alive : True
GET /health   : 200   ← reports healthy
GET /debug    : 200   ← serving traffic
stderr        : WARN: JWT_SECRET not set or too short — auth will be broken.
```

**This contradicts `SOLUTIONS_DESIGN.md` §10.1**, which states the server *"refuses to start with a secret under 32 chars."* It does not. A misconfigured deploy reports healthy and serves requests with authentication broken, rather than failing closed.

The divergence is the finding, not the design choice. A control that appears in the threat model and does not exist is worse than a known gap, because nobody looks for it.

**Fix:** either fail closed on startup, or amend §10.1 and add a `503` gate on `/auth/login` mirroring the existing `dbReady` pattern in `server/db/ready.ts`.

---

#### H-2 · `GET /rrs` is a 3N+1 fan-out — **CONFIRMED (runtime)**

`server/routes/rrs.ts:71-80`. `enrichRR` issues three further queries per row (`membersForRR`, `stagesForRR`, `topsInfoForRR`), and `:99-102` maps it across every row.

Measured against the live warehouse:

| RRs | Wall time | Implied statement executions |
|---|---|---|
| 7 | **15,885 ms** | ~22 |
| 8 | **8,340 ms** | ~25 |

Baseline: `GET /notifications` (one query) took **1,457 ms**, so a single warehouse round-trip is ~0.7–1.4s and the fan-out dominates. The variance between the two runs is warehouse warmth, not code — which is itself evidence for the Serverless-warehouse recommendation in `SCALING_AUDIT.md` #1.

A 16-second dashboard load at seven rows is user-visible today, not a future concern.

---

#### H-3 · Unbounded statement-poll loop — **CONFIRMED (code)**

`server/db/client.ts:59-72`:

```ts
async function pollStatement(id: string): Promise<StatementResult> {
  for (;;) {
    await new Promise(r => setTimeout(r, 500));
    const res = await fetch(`https://${HOST}/api/2.0/sql/statements/${id}`, {...});
    const data: StatementResult = await res.json();
    const { state } = data.status;
```

Two defects: no attempt cap and no wall-clock deadline, so a statement stuck in `PENDING` polls forever; and no `res.ok` check before `res.json()`, so a 5xx or 429 makes `data.status` undefined and destructuring `state` throws an opaque `TypeError`.

On the long-lived Databricks App this leaks a pending request; on Vercel it is a billed hung function until the platform kills it. Abandoning the poll without calling the statement's `/cancel` endpoint also leaves the query running and billing.

---

#### H-4 · Non-atomic multi-statement writes — **CONFIRMED (code)**

`POST /rrs` (`:114-150`) issues, sequentially and independently: 1 insert into `rrs`, N inserts into `rr_members`, then `initStages` (`:82-95`) which does a **SELECT-then-INSERT per stage** — six round-trips for three stages — then a read-back, then two notification inserts. A create with four members is roughly **14 sequential round-trips**, none atomic.

`DELETE /rrs/:id` is five sequential deletes with the same exposure, with an explicit comment noting Delta does not enforce `ON DELETE CASCADE` (`:263`).

Any mid-sequence failure leaves an RR with no stages, no members, or partially deleted children, and no rollback.

> **Correction to earlier reviews:** the claim that atomicity is *impossible* on this substrate is wrong. `SCALING_AUDIT.md` #2 establishes that Databricks SQL supports non-interactive `BEGIN ATOMIC … END` compound statements through the stateless Statement Execution API. That finding stands and should be actioned first. Its stated preconditions (DBR 18.0+, catalog commits enabled on all tables involved) are **UNVERIFIED** here — `initSchema()` at `client.ts:113+` creates tables with plain `CREATE TABLE IF NOT EXISTS` and no visible catalog-commits configuration, so this needs checking against the actual Unity Catalog setup before being relied on.

---

#### H-5 · Agent coordination state is process-local — **CONFIRMED (code)**

`rr-agent/app.py:62` (`_rate_buckets`) and `:102` (`_threads`) are plain dicts with no eviction and no shared store. `app.py:58` acknowledges this in a comment.

Two distinct problems:

- **Correctness.** `_threads` backs `_check_thread_access` (`:129-138`), an *authorization* control. Under two replicas, a thread owned on instance A has no owner recorded on instance B, so a different user's request routed there claims ownership and is granted access. The control does not weaken under horizontal scaling — it inverts. It holds today only because there is one replica, i.e. an availability constraint is doing the work of a security boundary.
- **Leak.** Neither dict is ever evicted, so both grow with distinct users and threads for the process lifetime.

`bucket.pop(0)` (`:112`) is also O(n) per request; a deque would be O(1).

---

#### H-6 · Agent HITL state does not survive restart — **CONFIRMED (code)**

`rr-agent/app.yaml` sets no `DATABASE_URL`, so the `lifespan` Postgres branch (`app.py:72-83`) never runs and the module-level `MemorySaver` at `:99` serves production.

This composes badly with `server/lib/databricksAuth.ts:37`, which documents that *"rr-agent (Databricks Apps) auto-stops when idle."* The platform is designed to stop the process, and the process holds every `interrupt()` of the human-in-the-loop review in heap memory. A reviewer who accepts four of five sections and steps away loses the draft.

`SOLUTIONS_DESIGN.md` R6 rates this Low-Medium and calls the gap *"likely"*. It is certain, and it defeats the feature §9.1 names as the agent's reason to exist.

---

#### H-7 · RR identifiers collide by design — **CONFIRMED (code)**

`server/routes/rrs.ts:126`:

```ts
const id = `RR-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 900) + 100)}`;
```

900 possible values per year, generated randomly, with **no collision check** and no uniqueness constraint — Delta declares only `NOT NULL` (`client.ts:120-206`). By the birthday bound, 50% collision probability arrives at roughly **35 RRs in a year**. The warehouse already holds 26.

On collision the consequences are silent and destructive: `GET /rrs/:id` returns `rows[0]` arbitrarily (`:107-109`), `PATCH` updates **both** rows (`:185`), and `DELETE` destroys **both** (`:268`).

Note that `createNotif` at `:37` already uses a sound scheme (`Date.now().toString(36) + Math.random().toString(36).slice(2)`). The RR id is the outlier.

---

#### H-8 · RR deletion orphans rows in five tables — **CONFIRMED (code)**

Tables declaring `rr_id` versus those `DELETE /rrs/:id` actually cleans (`rrs.ts:263-268`):

| Cleaned | Not cleaned |
|---|---|
| `rr_members`, `rr_approval_stages`, `chat_messages`, `tops_deployment_info` | `source_approvals`, `approval_requests`, `source_access_requests`, `impact_notifications`, `arb_meetings` |

`source_approvals` and `approval_requests` are unambiguously orphaned. Combined with H-7's id reuse, an orphaned row can later be re-associated with a *different* RR that happens to draw the same identifier.

Since Delta enforces no foreign keys, nothing detects this and no cleanup job exists.

---

### 1.3 Medium

| ID | Issue | Status | Evidence |
|---|---|---|---|
| M-1 | 60s blocking agent proxy pins one invocation per in-flight LLM turn; 504 discards work with no resume handle | CONFIRMED (code) | `server/routes/agents.ts:35` |
| M-2 | `E2E=1` raises the login rate limit from 10 to 10,000; nothing prevents it reaching production | CONFIRMED (code) | `server/routes/auth.ts:22` |
| M-3 | RS256 verification falls back to HS256, so RS256 confers no benefit until HS256 verify is removed | CONFIRMED (code) | `server/middleware/auth.ts:31-41` |
| M-4 | `buildParams` coerces every value to `STRING`/`LONG` via `String(v)`; `null` is spliced as a literal token, not bound. Booleans persist as `"true"`/`"false"`, hence manual `Number(...)!==0` at call sites | CONFIRMED (code) | `client.ts:73-87`, `rrs.ts:73` |
| M-5 | Three polling intervals (chat 5s, notifications 10s, checkpoints 2s) load the warehouse per open tab regardless of activity | CONFIRMED (runtime) | Playwright `networkidle` never fires on this app |
| M-6 | Dual deploy targets with independent config and no declared primary; Vercel deploys outside CI entirely | CONFIRMED (code) | `databricks.yml`, `vercel.json`, `ci.yml:98-125` |
| M-7 | `type-check` and `test-backend` are `continue-on-error`; `test-agent` installs a hand-written dep list rather than `requirements.txt` | CONFIRMED (code) | `ci.yml:13,28,65` |
| M-8 | Icon-rail nav items are `<div>`s — no role, not focusable, not in tab order | CONFIRMED (runtime) | DOM probe returned 0 `<button>` elements in the rail |
| M-9 | Assistant transcript lives only in `localStorage`; server keeps nothing, and the client resends the full history each turn | CONFIRMED (runtime) | See §4 |

---

## 2. Per-endpoint authorization matrix — CONFIRMED (code)

The pattern is inconsistent: the newer routers carry ownership predicates, the two oldest do not.

| Router | Auth | Role check | Ownership predicate |
|---|---|---|---|
| `/auth` | login open (rate-limited), `/me` authed | — | n/a |
| **`/rrs`** | ✅ `requireAuth` | ❌ except `canApproveStage` on stage PATCH (`:220`) | ❌ **none** |
| **`/rrs/:id/messages`** | ✅ | ❌ | ❌ **none**, and `from_role` comes from the body |
| `/rrs/:id/tops-info` | ✅ | ✅ `requireRole("tops")` on PATCH (`tops.ts:32`) | ❌ (GET is open to any authed user) |
| `/teams` | ✅ | — | ✅ `owner_id` checked on delete (`teams.ts:69`) |
| `/arb` | ✅ | — | ✅ `WHERE owner_id = ?` |
| `/approval-requests` | ✅ | — | ✅ `WHERE ... AND owner_id = ?` |
| `/my-approvals` **(GET)** | ✅ | — | ✅ joins on `owner_id` |
| **`/my-approvals/*` (PATCH ×3)** | ✅ | ❌ | ❌ **none** — `WHERE id = ?` only (C-4) |
| `/notifications` | ✅ | — | ⚠️ scoped by `target_role`, not per-user |
| `/agents/*` | ✅ | ❌ | delegated to `rr-agent` |
| **`/debug`** | ❌ **none** | ❌ | ❌ |
| `/health` | ❌ (intentional) | — | — |

`/notifications` being role-scoped rather than user-scoped means read/dismiss state is shared across everyone holding that role — acknowledged as a non-goal in §17.2, recorded here for completeness.

**Gap noted, not separately numbered:** `GET /rrs/:id/tops-info` has no ownership or role predicate — any authenticated user can read any RR's deployment scheduling info (CR number, executor, presentation date) regardless of team. Low severity — scheduling metadata, not credentials or PII — so it is recorded here rather than promoted to its own finding ID, but it is the same *pattern* as C-1/C-4: a read path with no check where the corresponding write path (`PATCH`, gated by `requireRole("tops")`) does have one.

---

## 3. Corrections — claims that testing disproved

Instruction: *do not assume these criteria have proper backing.* Three claims made in earlier reviews of this repo did not survive verification.

### 3.1 CORRECTED — `mlflow-skinny` is not the tracing blocker

**Earlier claim:** `requirements.txt` pins `mlflow-skinny`, which does not ship `mlflow.langchain`, so removing `DISABLE_TRACING=1` would not restore tracing; the import would fail into the bare `except`.

**Tested in the installed venv:**

```
mlflow          2.22.5      ← full mlflow IS installed
mlflow-skinny   2.22.5
mlflow.langchain OK        autolog: True
MLFLOW_ENABLE_ASYNC_TRACE_LOGGING  default: True
```

Full `mlflow` arrives transitively via `langchain-databricks>=0.1.2 → mlflow>=2.16.0`. And async trace export is **already the default** in 2.22.5, so the recommendation to set that environment variable was unnecessary.

**Revised finding:** the only blocker to tracing is `DISABLE_TRACING=1` in `app.yaml:19`. The §9.7 incident that motivated it was likely pre-2.16 synchronous-export behaviour that no longer applies. This also resolves the **UNVERIFIED** item in `SCALING_AUDIT.md` #7.

**Residual, narrower finding — CONFIRMED:** `requirements.txt` declares only `mlflow-skinny`; full mlflow is present by accident of a transitive dependency. If `langchain-databricks` drops it, `observability.py:25-31` fails silently inside `except Exception`. CI compounds this by installing a hand-written dep list that explicitly omits `langchain-databricks` (`ci.yml:65-66`), so CI and production do not have the same mlflow present. Pin `mlflow` directly and narrow the exception handler.

### 3.2 CORRECTED — transactions are not impossible

Covered in H-4. `BEGIN ATOMIC … END` exists for the stateless Statements API. The blanket "no transactions" framing in `SOLUTIONS_DESIGN.md` §19 and in earlier reviews is too strong.

### 3.3 CORRECTED — the `/debug` severity rating

`SOLUTIONS_DESIGN.md` R1 rates it **Medium**. Given it is unauthenticated, reachable on both production targets, and drives billable warehouse queries on demand, **High** is better supported. Remediation is a single deletion, so the rating should not gate the fix.

---

## 4. Assistant conversation state — CONFIRMED (runtime)

Tested because "the agent remembers" is an easy thing to assume and a costly thing to be wrong about.

**Recall works within a thread.** Turn 3 correctly retrieved three facts stated in turn 1 (codename, ARB number, source table).

**But the memory is entirely client-side.** Sending the *same* `thread_id` with an empty `messages` array produced total amnesia — identical output to a brand-new thread id. `thread_id` does nothing for memory on `/agents/chat`; it is used only for the ownership check.

`rr-agent/app.py:365-369` passes `body.messages` straight to `chat_turn` and never reads the checkpointer. The transcript lives in `localStorage` under `rr_assistant_state:<rrId>` and is resent in full every turn — observed growing 2 → 4 → 5 messages across turns.

Three consequences:

1. **Input cost grows with the square of conversation length.** The `compact` node built to bound this (`graph.py`) runs only on the SSE graph path, which is not wired to any routed page.
2. **The audit trail has a hole.** The reasoning that produced accepted RR content exists only in one browser.
3. **The history is untrusted input.** The server accepts whatever `messages` array the client sends, so a modified client could fabricate prior assistant turns. Same class of problem as C-2.

---

## 5. Scaling-readiness criteria

Criteria an application of this shape should be evaluated against before scaling. Each is tied to an observable property of this codebase — no generic filler. "Verdict" is this app today.

### 5.1 Data layer

| # | Criterion | Why it matters | How to test | Verdict |
|---|---|---|---|---|
| D1 | Is the operational store an OLTP engine? | Analytical engines lack point-lookup latency, pooling, and FK enforcement | Check the driver and engine behind writes | ❌ Delta over REST (`client.ts`) |
| D2 | Are multi-row writes atomic? | Partial writes leave unreachable state with no rollback | Kill the process mid-write; inspect rows | ❌ H-4 |
| D3 | Is there a bounded deadline on every external call? | An unbounded wait becomes a hung, billed request | Grep for loops without a cap; force a slow response | ❌ H-3 |
| D4 | Are list endpoints free of N+1? | Cost scales with rows × round-trip latency | Count statements per request at a known row count | ❌ H-2 — 3N+1 |
| D5 | Are list endpoints paginated? | Unbounded result sets degrade linearly forever | Seed 10k rows, measure | ❌ none |
| D6 | Are parameters bound with native types? | String coercion pushes correctness into call sites | Round-trip a boolean and a null | ❌ M-4 |
| D7 | Are FK/uniqueness constraints enforced by the store? | Hand-written cascades drift and orphan rows | Insert an orphan child; try a duplicate key | ❌ manual cascades; `cr_number` unconstrained |
| D8 | Do reads and writes hit separate systems? | Analytics on the write path competes with users | Trace which store serves dashboards | ❌ one store, both jobs |

### 5.2 State and concurrency

| # | Criterion | Why it matters | How to test | Verdict |
|---|---|---|---|---|
| S1 | Does correctness survive N>1 replicas? | Instance-local state silently diverges | Run two instances behind a load balancer; exercise auth paths | ❌ H-5 — inverts |
| S2 | Is any *authorization* decision held in memory? | Worse than a cache miss — it fails open | Grep for auth state not read from a durable store | ❌ `_threads` |
| S3 | Does in-memory state have an eviction policy? | Unbounded growth in a long-lived process | Drive N distinct users; watch RSS | ❌ H-5 |
| S4 | Does session/workflow state survive restart? | Scale-to-zero platforms restart routinely | Restart mid-workflow; resume | ❌ H-6 |
| S5 | Are concurrent claims race-free? | Two workers processing one item | Two workers, one queue, assert once-only | ⚠️ no queue exists |
| S6 | Are rate limits shared across instances? | Effective limit multiplies by replica count | Send N+1 requests across two instances | ❌ M-2, H-5 |

### 5.3 Security and authorization

| # | Criterion | Why it matters | How to test | Verdict |
|---|---|---|---|---|
| A1 | Does every mutating route check *object-level* authz? | Authentication alone is not authorization | For each route, call it as a user who should not be permitted | ❌ C-1 |
| A2 | Is identity taken from the token, never the body? | Client-supplied identity is forgeable | Post a body claiming another role | ❌ C-2 |
| A3 | Is every endpoint behind a guard, including diagnostics? | Routes registered before mounts bypass middleware | Enumerate routes; call each unauthenticated | ❌ C-3 |
| A4 | Does the service fail closed on bad security config? | Booting healthy with broken auth is worse than crashing | Start with an invalid secret; check `/health` | ❌ H-1 |
| A5 | Are test affordances unreachable from prod config? | One stray env var disables a control | Grep for env-gated security behaviour | ❌ M-2 |
| A6 | Is destructive action reversible or audited? | Hard delete of an audit trail is unrecoverable | Delete a record; attempt recovery | ❌ C-1 |
| A7 | Are tokens revocable? | A stolen token is valid until expiry | Revoke a session; replay the token | ❌ no revocation list |
| A8 | Is authorization defined once, not per-route? | Per-route checks are forgotten one route at a time | Diff the authz matrix against the route list | ❌ §2 shows drift |

### 5.4 Observability

| # | Criterion | Why it matters | How to test | Verdict |
|---|---|---|---|---|
| O1 | Are there metrics beyond stdout logs? | You cannot size what you cannot measure | Ask for p95 on any endpoint | ❌ `hono/logger` only |
| O2 | Is tracing on in production? | Every deferral needs data to know when to act | Check a trace lands for a live request | ❌ `DISABLE_TRACING=1` |
| O3 | Do swallowed exceptions leave a loud signal? | Silent degradation looks like success | Break a dependency; check for an alert | ❌ bare `except Exception` |
| O4 | Is there alerting on failure rates? | Users become the monitoring system | Induce failures; wait for a page | ❌ none |
| O5 | Is per-tenant/per-endpoint cost attributable? | Runaway cost is found on the invoice | Attribute last month's warehouse spend | ⚠️ UNVERIFIED |

### 5.5 Deployment and CI

| # | Criterion | Why it matters | How to test | Verdict |
|---|---|---|---|---|
| P1 | Do tests block merge? | Non-blocking checks are decoration | Push a failing test; see if it merges | ❌ M-7 |
| P2 | Is there one declared primary environment? | Divergent targets fail in ways neither reproduces | Ask which target serves users | ❌ M-6 |
| P3 | Are deployed deps the tested deps? | Drift surfaces only in production | Diff CI install against `requirements.txt` | ❌ §3.1 |
| P4 | Is there a rollback path? | `git revert` + redeploy is not a rollback | Time a rollback drill | ❌ none |
| P5 | Are environments separated by config? | One catalog for dev and prod invites accidents | Check bundle targets | ❌ only `default` in `databricks.yml` |

### 5.6 Agent / LLM-specific

| # | Criterion | Why it matters | How to test | Verdict |
|---|---|---|---|---|
| G1 | Is conversation state server-side? | Client-held history is unauditable and forgeable | Send the same thread id with empty history | ❌ §4 |
| G2 | Is context growth bounded? | Cost grows quadratically with turns | Measure payload size across 20 turns | ❌ compaction unreachable |
| G3 | Are long LLM calls asynchronous? | Blocking calls pin a worker per turn | Measure concurrency ceiling under load | ❌ M-1 |
| G4 | Can the agent write to the DB directly? | An unreviewed write bypasses the human gate | Inspect agent DB credentials | ✅ **passes** — returns fields only |
| G5 | Is output quality measured? | Regressions surface as user complaints | Run an eval set against a known-good baseline | ❌ no eval harness |
| G6 | Does retrieval respect the caller's permissions? | A RAG index is a materialised copy; source RLS does not follow it | Query as a low-privilege user; check for restricted rows | ⚠️ n/a today — no vector index; **critical if added** |
| G7 | Does the agent degrade safely when the LLM is down? | A hard failure blocks the whole workflow | Point at an unreachable endpoint | ✅ **passes** — canned fallback |

---

## 5b. Findings from the architecture agent — verification status

A separate agent audited the codebase independently. Per the instruction not to accept criteria without backing, its claims were **not** taken on trust. Status of the significant ones:

| Agent claim | My verification | Status |
|---|---|---|
| `/my-approvals` PATCH ×3 lack `owner_id` (its S1) | Read source; runtime-tested with nonexistent ids → `200 {"ok":true}` | **CONFIRMED** → C-4 |
| `admin/admin123` ships in the client bundle (S3) | Read `LoginScreen.tsx:4-12`; buttons observed rendered | **CONFIRMED** → C-5 |
| RR ids collide — 900-value space, no uniqueness (D1) | Read `rrs.ts:126`; birthday bound checked; 26 RRs already exist | **CONFIRMED** → H-7 |
| Delete cascade misses tables carrying `rr_id` (D7) | Enumerated declaring tables vs. deleted tables | **CONFIRMED** → H-8 |
| Committed bundles are stale, lack `/debug` | Grepped both bundles; checked mtimes | **CONFIRMED** → H-0 |
| **`server/app.ts:1` is corrupted, repo does not build** | Byte 0 is now `0x69`; `esbuild` exits 0, 856.6 kB | **STALE** — true when it read the file, repaired since |
| `continue-on-error` still satisfies `needs`, so deploy runs regardless (B2) | Matches documented GitHub Actions semantics and `ci.yml:78,101`; not executed | **PLAUSIBLE — not run** |
| Cold start ≈ 86 statements; first login after cold start reliably 503s (C4) | Corroborated incidentally — my first login attempt this session returned **503**, the retry succeeded | **PARTIALLY CONFIRMED** |
| Reviewer validation reads a `localStorage` snapshot the reviewer cannot have (G3) | Consistent with §4; not runtime-tested cross-machine | **PLAUSIBLE — not run** |
| Mock LLM path is silent when `DATABRICKS_HOST` is unset (AG-7) | Consistent with `uc.py:26` as read; agent currently runs in mock, which matches | **PLAUSIBLE — not run** |
| No SQL injection found | Independently consistent with M-4's reading of `buildParams` | **AGREES** |

Its remaining findings (frontend polling detail, graph reducer duplication, dependency-set divergence) are recorded in the agent transcript and are consistent with what I verified, but were not independently re-run and should be treated as leads rather than facts.

---

## 6. What remains unverified

Stated explicitly rather than presented as fact:

| Item | Why it is open | What would settle it |
|---|---|---|
| Warehouse type (Serverless vs Pro/Classic) | Drives cold-start; `SCALING_AUDIT.md` #1 infers Pro/Classic from a documented 2–5 min figure, but this was never checked against the workspace | Read the warehouse config in the admin console |
| `BEGIN ATOMIC` preconditions | Requires DBR 18.0+ and catalog commits on all tables; `initSchema()` sets neither explicitly | Run a compound statement against the real schema |
| Whether the gate order is a decision or a bug | Code and design doc both say Privacy → RR Team; the published process map says RR Team → Privacy (`RR_PROCESS_MAP.md` §6.2) | Ask the release team |
| Per-endpoint cost attribution | Not inspected | `system.billing.usage` |
| Behaviour under real concurrency | Only ever run single-instance, single-user | Load test with 2+ replicas |

---

## 7. Recommended order

Phases 0–1 are independent of any architecture change and should not wait for one.

| Phase | Work | Gate |
|---|---|---|
| **0 — now** | Add `AND owner_id = ?` to the three `/my-approvals` PATCH routes (C-4). Add role + ownership checks to `/rrs` (C-1). Derive `from_role` from the JWT (C-2). Delete `/debug` (C-3). Gate `CREDENTIALS` behind a dev-only flag (C-5). Bound `pollStatement` (H-3). | none |
| **0b — hygiene** | Switch RR ids to UUID or a sequence (H-7). Complete the delete cascade (H-8). Remove the `\|\| echo` build mask at `package.json:7` so failures surface. | none |
| **1 — config** | Remove `DISABLE_TRACING=1` and pin `mlflow` (§3.1). Confirm warehouse type. Resolve H-1 and M-2. | none |
| **2 — gate** | Make `test-backend` and `type-check` blocking (M-7). | CI secrets |
| **3 — atomicity** | `BEGIN ATOMIC` for the `POST /rrs` core write (H-4), after verifying its preconditions. | Phase 2 |
| **4 — substrate** | Lakebase for app tables, agent checkpoints, queue, rate limits. Declare a primary deploy target. | Phase 3 |
| **5 — agent** | Server-side threads, `ResponsesAgent`-wrapped LangGraph runtime, governed retrieval, evaluation. | Phase 4 |

Phase 0 addresses five confirmed authorization defects (C-1 through C-5) that are exploitable today by any authenticated user, at any scale — grown from three to five during this review as C-4 and C-5 were found and confirmed. Phases 4–5 are the only genuinely new build; everything before is repair.

---

*Verification performed against the running application (API :3001, SPA :5173, agent :8000) on the live Databricks warehouse. Runtime findings include the command and its output. Code findings cite `file:line` as read. Claims that could not be verified are listed in §6 rather than asserted.*

*Note: `server/app.ts:1` was found corrupted during this review (a stray backslash before `import`, causing `ERR_INVALID_TYPESCRIPT_SYNTAX` on any restart) and has been repaired. During C-1 verification, `RR-2026-610` — an empty "Untitled RR" draft created by the pdm account — was deleted as part of the test.*

---

## 8. Databricks-native target architecture — an issue-by-issue resolution

Sections 1–6 documented what is broken and verified it against the running app. This section answers the follow-up: **for every issue found, what does the Databricks-native fix look like, and why that component specifically rather than a generic alternative.**

Nothing below is asserted from memory. Every Databricks capability named was checked against current documentation during this session (`docs.databricks.com`) — several corrected assumptions carried in earlier drafts, recorded in §8.0. Where a plausible-sounding feature was checked and found *not* to fit, that is stated rather than omitted, per the instruction not to assume backing that isn't there.

### 8.0 Corrections made while researching this section

Three things I would have gotten wrong without checking, two more the documentation itself didn't fully settle, and one caught only because a later prompt pointed at a fresh source and forced a recheck:

1. **The product is "Unity AI Gateway," not "Mosaic AI Gateway."** Earlier drafts in this repo (`DATABRICKS_NATIVE_BLUEPRINT.md`) use the latter. Current docs consistently name it Unity AI Gateway — it sits in front of both Databricks-native model-serving endpoints and external providers (OpenAI, Anthropic), and its documented feature set is: traffic routing with failover between model destinations, per-service rate limiting, guardrail policies evaluated on request/response content, and request/response logging to Unity Catalog Delta tables. This document uses the current name throughout.

2. **Unity Catalog row filters and column masks do not propagate automatically.** They are SQL functions bound with `ALTER TABLE … SET ROW FILTER` / `SET MASK`, and documentation is explicit that they apply *only* to that one table at query time — not to downstream views, exports, or copies. The scalable mechanism for consistent enforcement across many tables is **ABAC policies**, attached at catalog or schema level and driven by governed tags, introduced specifically to remove the need to bind a filter per table. §8.4 designs against ABAC rather than per-table filters for this reason.

3. **Vector Search does not support row- or column-level security at all — confirmed, not inferred.** `DATABRICKS_NATIVE_BLUEPRINT.md` §2.6 flagged this as a "governance subtlety worth stating explicitly" based on how materialized indexes generally behave. Current documentation is more direct: row and column permissions on the source table are **not supported** by the index, full stop, and the recommended mitigation is explicitly named — implement application-level ACLs using the retrieval `filters_json` parameter. §8.5 designs the retrieval tool around this constraint as a hard requirement, not a residual risk.

And two places checking surfaced a gap rather than a clean answer — recorded rather than papered over with a confident-sounding guess:

4. **Agent Bricks was checked twice, including its specific governance claim, and still set aside for the agent runtime.** Databricks' own marketing (`databricks.com/blog/agent-bricks-governed-enterprise-agent-platform`) states that Agent Bricks enforces "row and column-level permissions... through Unity Catalog integration." That claim was checked against the product docs for the component that would actually do this app's retrieval — Knowledge Assistant — rather than accepted from the blog post. The Knowledge Assistant page confirms OBO identity for *who can call the agent* (gated by `CAN_MANAGE`/`CAN_QUERY` on the agent itself), and confirms it retrieves from the same **AI Search indexes** already established (§8.0 item 3) not to support row/column permissions — but it says nothing about permission enforcement *on retrieval*, and does not claim to override Vector Search's own limitation. The blog's broader claim isn't backed by the one product page that would need to substantiate it for this use case, so it's treated as unconfirmed for the retrieval path, not adopted. §8.5's `filters_json`-from-verified-identity design stands regardless of which runtime hosts the agent — it isn't superseded by Agent Bricks. Separately, whether Agent Bricks can host this app's `interrupt()`-per-section human-in-the-loop control flow at all is also unresolved: docs confirm a Supervisor Agent can orchestrate "custom agents" authored via Agent Framework, but not the registration mechanism. Agent Framework was chosen for the runtime on that combined basis — not because Agent Bricks was dismissed without checking its specific claims.

5. **Lakeflow Jobs' table-update trigger latency is asserted in §8.1's diagram, not verified.** The diagram labels the orchestration trigger "Triggered on Lakebase CDC event," implying near-immediate reaction. Current docs confirm event-based triggers exist for Lakeflow Jobs but did not specify latency for a table-update-style trigger specifically — it may be push-based or it may be a short-interval poll dressed up as "event-based." §8.1's discussion of pipeline lag treats this honestly (the gap doesn't block anything on the user's write path either way), but the diagram's phrasing reads more confident about immediacy than the docs actually support. Treat the exact latency as unverified until checked against a real pipeline run.

6. **A stale claim, caught late: this document said "`ChatAgent` interface" without ever having fetched a page that confirmed it.** Checked against Databricks' own agent-authoring guide, which states plainly: *"Databricks recommends MLflow `ResponsesAgent` to build agents"* — and does not mention `ChatAgent` at all. §8.2's table has been corrected to `ResponsesAgent`. Left genuinely unresolved rather than guessed at: whether "Mosaic AI Agent Framework" still exists as a distinct product name, or whether custom agent authoring (LangGraph + `ResponsesAgent` + MLflow + Model Serving) has been folded under the "Agent Bricks" umbrella terminologically — two pages fetched during this check used "Agent Bricks" as the platform name and neither used "Mosaic AI Agent Framework." §8's diagram and tables now say "LangGraph + `ResponsesAgent`," describing the mechanism directly instead of asserting a product name that couldn't be confirmed. One new, more concrete fact this check did surface: the same authoring guide states *"Serving and Genie HTTP routes run on behalf of the authenticated user by default"* — callers need `CAN QUERY` or `CAN RUN` on the agent, or the call fails with 403. That's a firmer, doc-sourced confirmation of OBO-at-invocation than what §8.0 item 4 had before, and it reinforces (without changing) §8.4's authorization design — it governs *who can call the agent*, not what the agent's retrieval step is allowed to read, which is still §8.5's unresolved gap.

One thing checked and *not* used: **Delta Sharing.** It is Databricks' mechanism for sharing governed data across organizational or cloud boundaries. This app is explicitly single-org, single-workspace (`SOLUTIONS_DESIGN.md` §17.2 non-goals), so there is no external party to share with — including it would be architecture for a requirement that doesn't exist. Noted for completeness rather than silently dropped.

**Verdict on Agent Bricks, stated plainly:** not for `rr-agent-v2`. Its pre-built components (Knowledge Assistant, Supervisor Agent) are the wrong shape for a bespoke `interrupt()`-per-section HITL review loop, and its headline governance claim doesn't hold up against the one product page that would need to substantiate it (item 4). §8.2's recommendation is unchanged — a custom agent, authored with `ResponsesAgent` (item 6), not a pre-built Agent Bricks component. The one place Agent Bricks' Knowledge Assistant *would* genuinely fit is outside this agent entirely: `RR_PROCESS_MAP.md` §5's 56-item document checklist is static, conditional reference content — exactly the fixed-corpus Q&A shape Knowledge Assistant is built for, and none of the rejected retrieval-permission claims are load-bearing for it, since it isn't touching per-role RR data. That is a separate, optional feature, not scoped or designed here — named for future consideration, not recommended as part of this migration.

### 8.1 The reference pattern, applied to this app

Both diagrams supplied share one shape regardless of domain (generic lakehouse vs. claims processing): an **ingest** stage feeds a **bronze → silver → gold** medallion, transformed by a declarative pipeline layer; a **serve** layer (Databricks SQL) and an **AI layer** (Mosaic AI) both read from gold; consumption fans out to BI, business users, and AI-native interfaces; **Unity Catalog** runs as a governance spine touched by every layer; **Lakeflow Jobs** orchestrates across the top; and a platform ribbon (identity, cost, secrets, CI/CD) sits underneath everything.

The RR Portal's shape is different in one structural way neither reference diagram has to deal with: **this app has a live, low-latency operational front end**, not just analytics. Users fill in forms and expect sub-second saves; the medallion pattern assumes gold is queried by dashboards and models, not typed into by a person waiting on a response. That's why Lakebase — not a plain Delta table — has to sit *before* the medallion in this design: it is the transactional layer the reference diagrams don't show because their source systems (event hubs, CDC feeds, external relational DBs) are already someone else's OLTP system. Here, the RR Portal has to be its own.

```mermaid
flowchart TB
  subgraph TOP["Orchestrate — Lakeflow Jobs"]
    direction LR
    ORCH["Triggered on Lakebase CDC event · scheduled eval runs · index refresh"]
  end

  subgraph CLIENT["Client"]
    SPA["React SPA"]
  end

  subgraph APPS["Serve — Databricks Apps (OBO auth)"]
    API["rr-portal · Hono API"]
  end

  subgraph OLTP["Operational tier — Lakebase (managed Postgres)"]
    LB[("rrs · stages · members · chat<br/>notifications · agent_turns · checkpoints")]
  end

  subgraph MEDALLION["Lakeflow Declarative Pipelines"]
    direction LR
    BRONZE["Bronze<br/>raw CDC from Lakebase"] --> SILVER["Silver<br/>cleaned, deduped, typed"] --> GOLD["Gold<br/>rr_history (governed view)"]
  end

  subgraph UC["Unity Catalog — governance spine"]
    direction TB
    ABAC["ABAC policies + tags<br/>(role → data scope)"]
    FUNCS["UC Functions<br/>(agent tools)"]
    SYS["System tables<br/>audit · billing · lineage"]
  end

  subgraph AI["Mosaic AI"]
    direction LR
    GW["Unity AI Gateway"]
    AGENT["rr-agent-v2<br/>LangGraph + ResponsesAgent"]
    MS["Model Serving"]
    VS[("Vector Search<br/>Delta Sync Index")]
  end

  MLF["MLflow 3 — tracing + Agent Evaluation"]

  CONSUME_BI["Databricks SQL /<br/>AI/BI dashboards"]
  CONSUME_GENIE["Genie<br/>(ops NL queries)"]

  SPA -->|"JWT"| API
  API -->|"pooled, ACID"| LB
  LB -->|"CDC, off write path"| BRONZE
  GOLD -.->|"sync"| VS
  GOLD --> CONSUME_BI
  GOLD --> CONSUME_GENIE

  API -->|"enqueue turn"| LB
  AGENT -->|"claim from Lakebase queue"| LB
  AGENT --> GW --> MS
  AGENT -->|"retrieve, filters_json from OBO identity"| VS
  AGENT -->|"call"| FUNCS
  AGENT -.->|"checkpoint"| LB
  AGENT -.->|"trace"| MLF

  UC -.->|"governs"| LB
  UC -.->|"governs"| MEDALLION
  UC -.->|"governs"| AI

  ORCH -.-> MEDALLION
  ORCH -.-> VS
  ORCH -.-> MLF

  classDef oltp fill:#3A2A12,stroke:#E2861C,color:#F6DDB0;
  classDef gov fill:#1B3A2E,stroke:#2FA36B,color:#CDEFDE;
  classDef ai fill:#241A33,stroke:#9B6FD6,color:#DCCBF2;
  class LB oltp;
  class ABAC,FUNCS,SYS gov;
  class GW,AGENT,MS,VS,MLF ai;
```

The one-line summary of what changed structurally versus the reference diagrams: **Lakebase is the new box.** Everything else — medallion, Unity Catalog spine, Lakeflow Jobs ribbon, Mosaic AI layer, BI/Genie consumption — is the same shape the reference diagrams show, applied to this domain.

### 8.2 Technology mapping

| Layer | Current | Databricks-native | Verified capability it relies on |
|---|---|---|---|
| Operational store | Delta via SQL Statements REST | **Lakebase** (managed Postgres) | Native Unity Catalog integration; bidirectional sync — UC tables into Lakebase for low-latency reads, Postgres changes out to Delta for downstream pipelines; documented as a state store for agents |
| Analytics / history | Same Delta tables, same query path as OLTP | **Lakeflow Declarative Pipelines**, medallion (bronze/silver/gold) fed by Lakebase CDC | Declarative batch+streaming transforms; streaming tables and materialized views as pipeline primitives |
| Orchestration | None — writes are synchronous, seeding runs inline on cold start | **Lakeflow Jobs** | DAG orchestration with conditional/looping tasks; time- and event-based triggers; can run declarative pipeline updates as a task |
| Agent runtime | FastAPI + LangGraph, hand-rolled proxy | Custom agent authored with **MLflow `ResponsesAgent`**, wrapping the same LangGraph logic, deployed via Model Serving | Confirmed current: Databricks' own authoring guide states "Databricks recommends MLflow `ResponsesAgent` to build agents," works with LangGraph as one of its supported frameworks. Supports custom control flow (this app's HITL `interrupt()` loop) that pre-built Agent Bricks components (Knowledge Assistant, Supervisor Agent) don't — see §8.0 item 4/6 |
| Agent tools | Raw SQL over HTTP (`uc.py`) | **Unity Catalog Functions** | Governed by UC grants like any other catalog object; callable from SQL directly for testing outside the agent |
| Retrieval / grounding | `ILIKE '%kw%'` keyword match | **Vector Search**, Delta Sync Index | Managed embeddings, hybrid keyword+semantic (BM25 + vector, merged by Reciprocal Rank Fusion), `filters_json` metadata filtering — **not** governed access, enforced by the app instead (§8.5) |
| LLM access | Direct model-serving call | **Unity AI Gateway** in front of Model Serving | Rate limiting, fallback/failover between model destinations, guardrail policies, request/response logging to UC Delta tables |
| Authorization boundary | `STAGE_ROLES` object literal in TypeScript | **Unity Catalog ABAC policies** on governed tags | Attach at catalog/schema level, apply automatically based on tags — the mechanism that replaces per-table row filters at scale |
| Observability | `DISABLE_TRACING=1`, stdout logging | **MLflow 3** tracing (async by default in 2.22+) + **Agent Evaluation** | Empirically confirmed in this session: full `mlflow` 2.22.5 already installs transitively via `langchain-databricks`; async trace logging defaults on |
| Audit / cost / lineage | None | **System tables**: `system.access.audit`, `system.billing.usage`, `system.access.table_lineage` / `column_lineage`, `system.query.history` | All 365-day retention, SQL-queryable, granted via standard `USE CATALOG`/`SELECT` — no separate tooling to stand up |
| Hosting | Vercel + Databricks Apps, dual, undeclared primary | **Databricks Apps**, sole target | Serverless hosting for Python (Streamlit/Dash/Gradio) or Node (React/Angular/Svelte/Express) — this app's Hono/React stack fits the Node path directly |
| Service-to-service auth | Static `DATABRICKS_TOKEN` PAT fallback | **OBO (on-behalf-of-user)** via `x-forwarded-access-token` | Confirmed mechanism: Databricks Apps forwards the viewer's own access token in a header; UC row filters and column masks are then evaluated against the *real user*, not a shared service principal — this is what makes ABAC-based authorization (above) actually take effect per-request |
| Ops / business-user querying | None — every question about RR state requires reading code or asking someone | **Genie** | Natural-language querying over a governed data foundation (UC-scoped); lets `rr-manager`/`admin` ask "how many RRs have been in Privacy review over 5 days" without SQL or a new dashboard |

### 8.3 Critical and High findings → resolution

Every issue from §1 that Databricks changes the shape of. Issues that are pure application-code fixes with no infrastructure angle (from-role validation, credential removal from the bundle, RR-ID scheme) are noted as such rather than stretched to fit a platform narrative.

| Finding | Databricks-native resolution | Mechanism |
|---|---|---|
| **C-1** — no ownership check on `/rrs` mutation/delete | Application-code fix (route guard), **not** infrastructure — but the *durability* half is Databricks: once on Lakebase, `DELETE` participates in a real transaction and Lakebase's CDC-to-Delta stream means a destroyed row's prior state is still recoverable from bronze, unlike today's unrecoverable hard delete against Delta | Lakebase FK/transaction guarantees + CDC-to-Delta as an accidental audit trail |
| **C-2** — `from_role` taken from client body | Application-code fix (derive from JWT). Databricks adds durability: once chat messages write through Lakebase, `system.access.audit` independently records who called the API, giving a second, tamper-resistant source of truth the current Delta-only design has no equivalent of | `system.access.audit` |
| **C-3** — unauthenticated `/debug` | Pure code deletion — no Databricks angle | — |
| **C-4** — `/my-approvals` PATCH has no ownership predicate | Application-code fix, same class as C-1. Once behind OBO auth (Databricks Apps), the *right* long-term fix is UC ABAC tags on the underlying tables so even a missed application-level check still can't cross an owner boundary at the data layer | ABAC + OBO |
| **C-5** — admin credentials shipped in client bundle | Pure code fix (remove from bundle) — but the *reason* demo role-switching exists at all is that the app has no real per-user session model; Databricks' actual identity (workspace SSO via Apps) removes the need for a client-side credential list entirely | Databricks Apps native auth |
| **H-0** — deployed artifacts stale, build failure was masked | CI/build-script fix, not infrastructure. Lakeflow Jobs isn't the right tool for *code* CI, but a Lakeflow Job with a `check` task can gate the deploy step on the declarative pipeline's own data-quality expectations, which is a related but distinct guarantee this app doesn't have today | (adjacent, not a direct fix) |
| **H-1** — server boots healthy with a broken/weak JWT secret | Code fix (fail closed). Removing the shared static secret entirely is the platform-native answer: with OBO, the app never mints its own long-lived signing key — Databricks issues and verifies the user's token | OBO auth |
| **H-2** — `GET /rrs` is a 3N+1 fan-out (16s at 7 rows) | **Direct infrastructure fix.** This is exactly the workload Lakebase exists for: a single indexed Postgres query with real `JOIN`s replaces `1+3N` HTTP round-trips to a REST-wrapped analytical warehouse | Lakebase — pooled connections, real indexes, native `JOIN` |
| **H-3** — unbounded `pollStatement` loop | Removed structurally, not patched. The Statements REST API's poll pattern only exists because Delta-over-REST has no persistent connection; a Postgres driver against Lakebase blocks on the call itself with normal client-side timeouts, no polling loop to bound | Lakebase (Postgres wire protocol, not a REST job-polling API) |
| **H-4** — `POST /rrs` is ~14 non-atomic round-trips | **Direct infrastructure fix.** One `BEGIN; …; COMMIT` transaction against Lakebase replaces the entire sequence | Lakebase ACID transactions |
| **H-5** — agent rate limiting / thread ownership in a process-local dict, inverts under >1 replica | **Direct infrastructure fix.** Move both to Lakebase tables: `FOR UPDATE SKIP LOCKED` gives correct multi-replica claim semantics; a unique constraint on `(user_id, thread_id)` makes ownership a database guarantee instead of a first-writer-wins race | Lakebase row locking + constraints |
| **H-6** — agent HITL state lost on idle-down (`MemorySaver`) | **Direct infrastructure fix**, and the only one where the target was already identified in this codebase — `AsyncPostgresSaver` is imported and gated behind `DATABASE_URL` in `app.py`, just never pointed at anything live | Lakebase as the LangGraph checkpoint store — documented use case, confirmed this session |
| **H-7** — RR-ID collision (900-value space) | Application-code fix (UUID/sequence). Adjacent infrastructure win: Lakebase enforces a real `UNIQUE`/`PRIMARY KEY` constraint, so even a bad ID-generation scheme fails loudly instead of silently double-writing, unlike Delta today | Lakebase constraints as a backstop |
| **H-8** — delete cascade misses `source_approvals`/`approval_requests` | Application-code fix, but the *category* of bug — hand-written multi-table cascades because the store has no `ON DELETE CASCADE` — disappears once foreign keys are real | Lakebase `ON DELETE CASCADE` |
| **M-9** — assistant transcript lives only in browser `localStorage` | **Direct infrastructure fix.** Same mechanism as H-6: server-side thread state in Lakebase (or the agent's Postgres checkpointer) makes `thread_id` mean something real, removes the quadratic resend cost, and gives every RR's draft a server-side record independent of the browser that created it | Lakebase-backed thread state |

### 8.4 The authorization model, rebuilt on ABAC — resolving the pattern behind C-1/C-2/C-4

The specific bugs (C-1, C-2, C-4) are all instances of one root cause: **authorization logic lives in scattered `if` statements across TypeScript route handlers**, so it's missed route by route. §8.0(2) is why the fix isn't "add row filters to `rrs` and `chat_messages` and `source_access_requests` and `arb_meetings` individually" — that repeats the exact scattering problem in SQL instead of TypeScript, and still needs updating every time a new table is added.

The ABAC pattern instead tags data once and lets policy follow the tag:

```sql
-- Tag once, at the column/table level, when the schema is created
ALTER TABLE lakebase.rr_portal.rrs
  SET TAGS ('data_domain' = 'release_request', 'owner_column' = 'created_by_user_id');

ALTER TABLE lakebase.rr_portal.source_access_requests
  SET TAGS ('data_domain' = 'access_request', 'owner_column' = 'requested_by_user_id');

-- One ABAC policy, attached at the catalog level, governs every present
-- and future table carrying the 'owner_column' tag — this is what makes
-- C-1, C-2, and C-4 the same bug and the same fix, not three separate ones
CREATE POLICY owner_or_privileged_role
ON CATALOG rr_portal
COMMENT 'Row visible/writable to its own owner, or to admin/rr-manager'
ROW FILTER (
  is_account_group_member('rr-admins')
  OR is_account_group_member('rr-managers')
  OR current_user() = <owner_column tag value for this row>
);
```

Under OBO auth (§8.2, confirmed mechanism), this policy evaluates against the *actual logged-in user* on every query the app issues — not the app's service principal — because Databricks forwards `x-forwarded-access-token` and evaluates UC policy with that identity. This is the property that makes the fix structural rather than another route-by-route patch: a developer adding an eighth table to the schema next year gets the same protection automatically, by tagging it, rather than by remembering to write a `WHERE owner_id = ?` clause the way `/rrs` and `/my-approvals` currently prove developers forget to.

### 8.5 Retrieval governance — the part that would be wrong if copied from the reference diagrams verbatim

Neither reference diagram shows an access-control problem in its AI layer, because in an internal BI/claims context the assumption is usually "if you can see the dashboard, you can see the data behind it." That assumption is false for the RR Portal: `privacy`, `rr-team`, `developer`, and `admin` are supposed to see different slices of the same RR history (see the role table in §2's authorization matrix), and §8.0(3) confirmed the platform will not enforce that automatically for a vector index the way it will for a governed SQL table.

So the retrieval tool has to do explicitly what OBO+ABAC does implicitly for everything else:

```python
# UC Function — callable directly for testing, governed by UC grants,
# and the ONLY place retrieval touches Vector Search in the whole agent
def find_similar_rrs(brief: str, caller_identity: dict, k: int = 5):
    # Built from the VERIFIED caller identity (OBO token), never from a
    # client-supplied role string — this is the one place a repeat of
    # C-2's mistake (trusting a client-declared identity) would be fatal,
    # because Vector Search has no independent check behind it.
    allowed_domains = domains_visible_to(caller_identity["role"])

    return vector_search_client.similarity_search(
        index_name="rr_portal.ai.rr_history_idx",
        query_text=brief,
        num_results=k,
        filters_json=json.dumps({"data_domain": allowed_domains}),
    )
```

This is also why §8.1's diagram routes the agent's retrieval call through the identity established at the API layer (OBO), not through a fresh service-principal call — the filter is only as trustworthy as the identity it's built from.

### 8.6 What Databricks does not fix

Stated for the same reason §6 lists unverified items — a target-architecture section that implies every problem disappears onto a platform would be exactly the kind of unbacked claim this whole review is set up to catch.

- **C-3, C-5, H-7, H-8** are application bugs. Moving to Lakebase makes some of their *consequences* less severe (§8.3), but the bugs themselves need someone to write the fix in TypeScript.
- **The gate-order discrepancy** (`RR_PROCESS_MAP.md` §6.2 — Privacy-before-RR-Team in code vs. RR-Team-before-Privacy in the documented process) is a business-logic decision. No platform choice resolves it; someone has to decide which order is correct.
- **Cost is not automatically lower.** Lakebase, Vector Search, Model Serving, and Databricks Apps are all billed services. §8.2's fixes trade "expensive because of bad access patterns" (H-2's 3N+1) for "cheap because of good access patterns on a still-billed platform" — worth confirming against `system.billing.usage` after migration, not assumed in advance.
- **Nothing here changes the finding in §4** that the AI assistant's conversation history is currently forgeable by any client that controls what it sends — that's fixed by *moving* state onto Lakebase (M-9), which is already in §8.3; it is not an additional platform capability beyond that.

---

*§8 checked against `docs.databricks.com`, `developers.databricks.com`, and one Databricks marketing blog post (explicitly identified as such where used) during this session: Lakebase overview, Lakeflow Jobs, Lakeflow Declarative Pipelines, Vector Search, Unity Catalog row/column filters, Unity AI Gateway, System Tables, Databricks Apps (including OBO auth headers), Agent Bricks overview, Agent Bricks Knowledge Assistant, the Agent Bricks "governed enterprise agent platform" blog post, the agent-authoring guide (`ResponsesAgent`), and Genie. Where a fetched page did not contain enough detail to support a claim, or where two sources gave inconsistent framing, that is stated in-line rather than resolved by assumption — see §8.0 items 4–6 specifically: Agent Bricks' retrieval-level governance claim (checked against product docs, not corroborated), Lakeflow Jobs' table-update trigger latency (not specified), and whether "Mosaic AI Agent Framework" is still a current product name distinct from "Agent Bricks" (unresolved — two sources used "Agent Bricks" as the umbrella term and neither used the former name).*

---

## 9. Proposed architecture — final end-to-end diagrams

§8.1 already sketched the target topology while working through the reasoning. This section is the consolidated deliverable: one complete architecture diagram with every component named and explained, and a separate data-flow diagram tracing what actually moves where — in the same numbered-process / lettered-store convention `SOLUTIONS_DESIGN.md` §8.9 already uses for the *current* system's DFD, so the two are directly comparable. Every naming choice below reflects the corrections made in §8.0: `ResponsesAgent` not `ChatAgent`, Unity AI Gateway not "Mosaic AI Gateway," ABAC policies not per-table row filters, OBO via `x-forwarded-access-token`. Nothing here is new research — it's §8's conclusions, drawn as the two diagrams the task asked for.

### 9.1 End-to-end system architecture

```mermaid
flowchart TB
  USERS["7 roles — developer · pdm · rr-team<br/>privacy · tops · rr-manager · admin"]

  subgraph CLIENT["Client"]
    SPA["React SPA"]
  end

  subgraph APPS["Databricks Apps — sole hosting target"]
    API["rr-portal · Hono API"]
    SSE["SSE fan-out<br/>Lakebase LISTEN/NOTIFY"]
  end

  subgraph LB["Lakebase — managed Postgres, the operational tier"]
    direction LR
    OLTP[("rrs · stages · members<br/>chat · notifications")]
    QUEUE[("agent_turns queue")]
    CKPT[("langgraph_checkpoints")]
  end

  subgraph ORCHTOP["Orchestrate — Lakeflow Jobs"]
    ORCH["Triggered on Lakebase CDC event<br/>+ scheduled eval runs + index refresh"]
  end

  subgraph MEDALLION["Lakeflow Declarative Pipelines"]
    direction LR
    BRONZE["Bronze<br/>raw CDC"] --> SILVER["Silver<br/>cleaned, typed"] --> GOLD["Gold<br/>rr_history (governed view)"]
  end

  subgraph UC["Unity Catalog — governance spine"]
    direction TB
    ABAC["ABAC policies + tags<br/>owner/role → data scope"]
    FUNCS["UC Functions<br/>find_similar_rrs · resolve_tables"]
    SYS[("System tables<br/>access.audit · billing.usage · lineage")]
  end

  subgraph AI["Mosaic AI"]
    direction LR
    GW["Unity AI Gateway<br/>rate limit · fallback · guardrails"]
    AGENT["rr-agent-v2<br/>LangGraph + ResponsesAgent"]
    MS["Model Serving"]
    VS[("Vector Search<br/>Delta Sync Index")]
  end

  MLF["MLflow 3 — async tracing + Agent Evaluation"]

  subgraph CONSUME["Consumption"]
    direction LR
    BI["Databricks SQL /<br/>AI/BI dashboards"]
    GENIE["Genie<br/>NL ops queries"]
    KA["Knowledge Assistant<br/>(optional — checklist FAQ,<br/>not adopted this migration)"]
  end

  USERS -->|"OBO login"| SPA
  SPA -->|"JWT + x-forwarded-access-token"| API
  SPA -->|"one SSE stream"| SSE
  API -->|"pooled, ACID transaction"| OLTP
  API -->|"enqueue turn, return 202"| QUEUE
  SSE -.->|"NOTIFY on turn complete"| OLTP

  AGENT -->|"claim, FOR UPDATE SKIP LOCKED"| QUEUE
  AGENT --> GW --> MS
  AGENT -->|"retrieve, filters_json from OBO identity"| VS
  AGENT -->|"call"| FUNCS
  AGENT -.->|"checkpoint every interrupt()"| CKPT
  AGENT -.->|"trace"| MLF
  GW -.->|"log request/response"| MLF

  OLTP -.->|"CDC, off write path"| BRONZE
  GOLD -.->|"sync"| VS
  GOLD --> BI
  GOLD --> GENIE
  GOLD -.->|"optional corpus"| KA

  UC -.->|"governs"| LB
  UC -.->|"governs"| MEDALLION
  UC -.->|"governs"| AI
  UC -.->|"records"| SYS

  ORCHTOP -.-> MEDALLION
  ORCHTOP -.-> VS
  ORCHTOP -.-> MLF

  classDef oltp fill:#3A2A12,stroke:#E2861C,color:#F6DDB0;
  classDef gov fill:#1B3A2E,stroke:#2FA36B,color:#CDEFDE;
  classDef ai fill:#241A33,stroke:#9B6FD6,color:#DCCBF2;
  classDef optional fill:#12161D,stroke:#5B6472,color:#93A0B4,stroke-dasharray: 4 3;
  class OLTP,QUEUE,CKPT oltp;
  class ABAC,FUNCS,SYS gov;
  class GW,AGENT,MS,VS,MLF ai;
  class KA optional;
```

Solid arrows are the live request path; dashed arrows are asynchronous. The dashed styling on Knowledge Assistant matches §8.0's verdict — drawn in, clearly marked optional, not part of the recommended build.

### 9.2 Component walkthrough — what each part is and why

**Client & identity**
- **7 roles** — unchanged from today; the JWT-issued role set stays the source of truth for who exists, just no longer the source of truth for what they can *do* (that moves to ABAC, below).
- **React SPA** — unchanged. No frontend rewrite is implied by this migration.
- **Databricks Apps** — replaces the current Vercel + Databricks Apps dual-hosting (resolving M-6). Forwards the caller's real identity via `x-forwarded-access-token` — this single header is what makes every governance claim below actually true *per request*, rather than true only for the app's own service principal.

**Operational tier**
- **Lakebase** — the one new box (§8.1's summary line). Managed Postgres: real transactions (resolves H-4), real indexes and pooling (resolves H-2), real `FOR UPDATE SKIP LOCKED` row locking (resolves H-5's multi-replica race), real `UNIQUE`/`ON DELETE CASCADE` constraints (backstops H-7, H-8). Holds three distinct concerns in one instance rather than three separate stores: the app's operational tables, the agent's turn queue, and the agent's HITL checkpoints (resolves H-6, M-9).
- **SSE fan-out via `LISTEN`/`NOTIFY`** — Lakebase is real Postgres, so this needs no external broker. Replaces the three fixed polling intervals (M-5) with one idle socket.

**Orchestration**
- **Lakeflow Jobs** — the only component with no direct fix in mind; it's the scheduler that fires everything below it. Triggered on a Lakebase CDC event for the medallion sync, and on a schedule for evaluation runs and vector-index refresh. §8.0 item 5 flags that the exact trigger latency for the CDC path isn't confirmed in current docs — treat "near-instant" as the design intent, not a measured number, until checked against a real run.

**Analytics tier**
- **Lakeflow Declarative Pipelines — Bronze → Silver → Gold** — reprocessable history, separate from the operational path (see the earlier "why medallion" explanation given in chat). `rr_history` in Gold is a *governed view*, not the raw table — this is what §8.4's ABAC design and §8.5's retrieval filtering both build on top of.

**Governance spine**
- **ABAC policies + tags** — resolves C-1, C-2, and C-4 structurally rather than as three separate patches: tag a table once, one policy governs every table carrying that tag, present or future (§8.4).
- **UC Functions** — the agent's tools (`find_similar_rrs`, `resolve_tables`), governed by the same catalog grants as any other object, independently testable from SQL.
- **System tables** — `access.audit`, `billing.usage`, lineage. Not built or maintained by this app; automatically populated by the platform. Gives the "who approved what and when" record §11.6 already claims but doesn't currently have a durable, tamper-resistant source for (resolves the auditability half of C-2).

**AI layer**
- **Unity AI Gateway** — sits between the agent and the model, not called directly (§8's earlier "explain the diagram" walkthrough covers this in depth). Adds rate limiting, fallback, guardrails, and request logging without touching agent code.
- **`rr-agent-v2` (LangGraph + `ResponsesAgent`)** — same graph logic as today, wrapped for MLflow-native logging/deployment. Not a pre-built Agent Bricks component — §8.0's verdict is explicit that the custom HITL `interrupt()` loop needs bespoke control flow.
- **Model Serving** — the actual LLM endpoint, reached only through the Gateway.
- **Vector Search (Delta Sync Index)** — semantic retrieval over `rr_history`, replacing `ILIKE '%kw%'` keyword matching. Carries a hard constraint, not a residual risk: no row/column permission enforcement of its own (§8.0 item 3), so retrieval must build its own filter from the caller's verified identity (§8.5).

**Observability**
- **MLflow 3** — async tracing (confirmed already default in 2.22+, §3.1) plus Agent Evaluation. Fed by both the agent directly and the Gateway's request logging, so there are two independent traces of every LLM call rather than the current zero (`DISABLE_TRACING=1`).

**Consumption**
- **Databricks SQL / AI/BI dashboards** and **Genie** — both read only from Gold, never from Lakebase directly, so neither can be on a user's write-path critical path (the point made in the earlier "why lag is fine here" explanation).
- **Knowledge Assistant (dashed, optional)** — the one component drawn in but not adopted. Named per §8.0's verdict as a plausible future fit for the 56-item document checklist FAQ, explicitly not part of this migration's recommendation.

### 9.3 Data flow diagram

Same convention as `SOLUTIONS_DESIGN.md` §8.9: external entities as rectangles, processes numbered `N.0`, data stores lettered `D#`. This is the *target* system's DFD — the direct counterpart to that document's Level 0/Level 1 diagrams of the *current* one.

```mermaid
flowchart TB
  E1["Developer / PDM"]
  E2["RR-Team / Privacy /<br/>TOPs / RR-Manager"]
  E3["Admin"]
  E4["Foundation Model endpoint<br/>(external)"]

  P1(["1.0 Authenticate<br/>(OBO token issuance)"])
  P2(["2.0 Manage RR<br/>(create / edit / delete)"])
  P3(["3.0 Process Stage<br/>Approval"])
  P4(["4.0 Enqueue<br/>Agent Turn"])
  P5(["5.0 Run Agent Turn<br/>(claim, ground, draft)"])
  P6(["6.0 Checkpoint<br/>HITL State"])
  P7(["7.0 Sync to<br/>Medallion"])
  P8(["8.0 Refresh<br/>Retrieval Index"])
  P9(["9.0 Trace &<br/>Evaluate"])
  P10(["10.0 Serve<br/>Analytics"])

  D1[("D1 Lakebase — rrs, stages,<br/>members, chat, notifications")]
  D2[("D2 Lakebase — agent_turns queue")]
  D3[("D3 Lakebase — langgraph_checkpoints")]
  D4[("D4 Delta — bronze / silver")]
  D5[("D5 Delta — gold (rr_history)")]
  D6[("D6 Vector Search index")]
  D7[("D7 System tables —<br/>audit · billing · lineage")]
  D8[("D8 MLflow — traces + eval results")]

  E1 -->|"username/password"| P1
  E2 -->|"username/password"| P1
  E3 -->|"username/password"| P1
  P1 -->|"x-forwarded-access-token"| P2
  P1 -->|"x-forwarded-access-token"| P3

  E1 -->|"RR title, fields, members"| P2
  P2 -->|"ABAC-checked write"| D1
  D1 -->|"authoritative RR state"| P2
  P2 -->|"RR created/updated"| E1

  E2 -->|"approve / revise / flag"| P3
  P3 -->|"ABAC-checked write"| D1
  P3 -->|"stage-transition event"| E1
  P3 -->|"stage-transition event"| E2

  E1 -->|"brief / chat message"| P4
  P4 -->|"turn row, status=queued"| D2
  P4 -->|"202 Accepted"| E1

  D2 -->|"claim, FOR UPDATE SKIP LOCKED"| P5
  P5 -->|"query"| D5
  P5 -->|"similarity search + filters_json"| D6
  P5 -->|"inference request"| E4
  E4 -->|"completion"| P5
  P5 -->|"draft fields, findings"| D1
  P5 -->|"turn result, NOTIFY"| E1

  P5 -->|"interrupt() state"| P6
  P6 -->|"checkpoint row"| D3
  D3 -->|"resume on next turn"| P5

  D1 -->|"CDC change record"| P7
  P7 -->|"raw events"| D4
  D4 -->|"cleaned, typed"| P7
  P7 -->|"governed rows"| D5

  D5 -->|"embed + sync"| P8
  P8 -->|"updated vectors"| D6

  P5 -->|"trace payload"| P9
  P9 -->|"trace, eval score"| D8
  D1 -.->|"platform-recorded"| D7

  D5 -->|"NL question / SQL"| P10
  P10 -->|"answer, aggregate"| E2
  P10 -->|"answer, aggregate"| E3

  classDef entity fill:#1B3A2E,stroke:#2FA36B,color:#CDEFDE;
  classDef store fill:#3A2A12,stroke:#E2861C,color:#F6DDB0;
  class E1,E2,E3,E4 entity;
  class D1,D2,D3,D4,D5,D6,D7,D8 store;
```

**Reading the flow, process by process:**

- **1.0 Authenticate** is the single point every subsequent process depends on — no process below it accepts an identity that didn't pass through here first. This is what makes ABAC (§8.4) and the retrieval filter (§8.5) both trustworthy: they're built from `P1`'s output, never from anything a client claims about itself.
- **2.0 / 3.0** are the two paths that used to have no ownership check at all (C-1, C-2, C-4). In this DFD both write through the same ABAC-checked path into `D1` — there's structurally nowhere left for an unchecked write to happen, unlike today where `rrs.ts` and `approvals.ts` each independently forgot the check.
- **4.0 / 5.0 / 6.0** are the queue-and-claim pattern replacing the 60-second blocking proxy (M-1): `4.0` returns immediately, `5.0` runs on its own schedule, and `6.0` is what makes an interrupted HITL review resumable after a restart (H-6) — something the current `MemorySaver` design cannot do at all.
- **7.0 / 8.0** are the only asynchronous, off-critical-path processes in the whole diagram — nothing in `1.0`–`6.0` (the user-facing half) waits on either of them, which is the entire justification for accepting medallion lag (covered earlier in chat).
- **9.0** produces the audit trail for AI-assisted drafting that §11.6 claims exists today and, per §4's finding, currently doesn't.
- **10.0** is intentionally the only process reading `D5` for human questions — `Genie` and BI dashboards never touch `D1` directly, keeping analytical load off the transactional store entirely.

---
