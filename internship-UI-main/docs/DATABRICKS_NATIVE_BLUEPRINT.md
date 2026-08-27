# RR Portal — Security Audit Delta & Databricks-Native Target Architecture

**What this document is:** a two-part architectural intervention. Part 1 records audit findings that are **not** present in the existing docs — six of them security-relevant, two of which contradict claims `SOLUTIONS_DESIGN.md` makes. Part 2 specifies a Databricks-native target architecture built on Lakebase, Vector Search, and the Mosaic AI Agent Framework.

**Relationship to the existing docs — read those first, this does not restate them:**

| Doc | Covers | This doc's relationship |
|---|---|---|
| `SOLUTIONS_DESIGN.md` | Current architecture, API contracts, STRIDE threat model, risk register R1–R7 | Adds five findings absent from §10.3; corrects §10.1 and §10.2 |
| `SCALING_AUDIT.md` | Throughput, multi-replica correctness, cost — findings #1–#8 | Accepted in full. Its #2 corrects a claim this audit would otherwise have made; its #7 open question is resolved below |
| `DATABRICKS_ARCHITECTURE.md` | Why each current component landed where it did. Explicitly *"not a migration proposal"* | This doc is the migration proposal that one declines to be |

**Scope checked against code:** `server/app.ts`, `server/routes/rrs.ts`, `server/routes/auth.ts`, `server/routes/agents.ts`, `server/middleware/auth.ts`, `server/db/client.ts`, `server/lib/databricksAuth.ts`, `rr-agent/app.py`, `rr-agent/graph.py`, `rr-agent/uc.py`, `rr-agent/observability.py`, `rr-agent/requirements.txt`, `rr-agent/app.yaml`, `databricks.yml`, `vercel.json`, `.github/workflows/ci.yml`.

**Current traffic:** single-digit RRs, 7 users. As `SCALING_AUDIT.md` correctly insists, read every *scaling* recommendation against that baseline. **The Part 1 security findings are not subject to that caveat** — F-01 and F-02 are exploitable by any authenticated user today, at any volume.

---

## Part 1 — Audit delta

### 1.1 Summary

| ID | Severity | Component | Root cause | In existing docs? |
|---|---|---|---|---|
| **F-01** | **Critical** | `server/routes/rrs.ts:154,260` | No object-level authorisation on RR mutation or deletion | **No** — and contradicts §10.2 |
| **F-02** | **Critical** | `server/app.ts:31` | Unauthenticated diagnostic endpoint registered above all guards | R1 (Medium — under-rated) |
| **F-03** | **High** | `server/db/client.ts:59` | Unbounded statement-poll loop, no deadline, no `res.ok` check | **No** |
| **F-04** | **High** | `server/middleware/auth.ts:8` | Documented "refuses to start on weak secret" control is not implemented | **No** — contradicts §10.1 |
| **F-05** | **Medium** | `server/routes/auth.ts:22` | `E2E` env var raises login rate limit from 10 to 10,000 | **No** |
| **F-06** | **Medium** | `rr-agent/requirements.txt` + `observability.py` | `mlflow-skinny` does not ship `mlflow.langchain`; import failure is swallowed | **No** — resolves `SCALING_AUDIT.md` #7's *Unverified* flag |
| **F-07** | **Low** | `server/db/client.ts:73` | `buildParams` coerces all values to `STRING`/`LONG`; `null` spliced as a literal | **No** |

Findings already well covered elsewhere — `POST /rrs` atomicity (R3 / `SCALING_AUDIT.md` #2), in-memory rate limiter and thread ownership (R2 / #3), `GET /rrs` round trips (#4), polling (#5), `MemorySaver` in production (R6), dual-hosting (R4), CI non-blocking (R7 / #8) — are **not** repeated here. Part 2 addresses them structurally.

---

### 1.2 F-01 — Broken object-level authorisation on `/rrs` · Critical

`server/routes/rrs.ts:6` mounts `requireAuth` and nothing else:

```ts
const rrs = new Hono<{ Variables: { user: JWTPayload } }>();
rrs.use("*", requireAuth);
```

`PATCH /rrs/:id` (`:154`) and `DELETE /rrs/:id` (`:260`) carry no `requireRole` guard and no owner predicate. The only authorisation check anywhere in the file is `canApproveStage` at `:220`, which guards stage transitions only.

**Consequence.** Any authenticated user of any role — including `developer`, the lowest-privilege persona — can edit or permanently delete any release request in the system. The delete path is worse than the edit path, because it cascades explicitly:

```ts
// Explicit cascades — Delta doesn't enforce ON DELETE CASCADE
await query("DELETE FROM rr_members WHERE rr_id = ?",           [id]);
await query("DELETE FROM rr_approval_stages WHERE rr_id = ?",   [id]);
await query("DELETE FROM chat_messages WHERE rr_id = ?",        [id]);
await query("DELETE FROM tops_deployment_info WHERE rr_id = ?", [id]);
await query("DELETE FROM rrs WHERE id = ?",                     [id]);
```

`rr_approval_stages` and `chat_messages` are the timestamped, attributed audit trail that §11.6 names as the platform's compliance basis and §2.5 gives as a founding justification for the project. A single unprivileged `DELETE` destroys both, irreversibly — there is no soft-delete, no tombstone, and Delta time-travel is not wired to any recovery path in the application.

**This contradicts the design document.** §10.2 states:

> Resource-level checks via `WHERE owner_id = ?` predicates — a user can't reach another user's records by guessing an ID.

That is accurate for `/teams` and `/approval-requests`, both of which are genuinely `owner_id`-scoped. It is false for `/rrs`, which has no `owner_id` column at all — `rrs` carries `created_by` as a display name string, never used as a predicate.

**Fix.** Two changes, both small:

1. Add `requireRole` to the destructive route. Deletion should be `admin` and `rr-manager` only; there is no product reason a developer deletes an RR.
2. Add an authorship predicate to `PATCH`, scoped to the RR's own members, so authors edit their own RRs and reviewers act through the stage routes that already check `canApproveStage`.

```ts
// deletion is an administrative action, not an authoring one
rrs.delete("/:id", requireRole("admin", "rr-manager"), async (c) => { … });

// authors may edit their own RR; reviewers use the stage routes
const isAuthor = (await query(
  "SELECT 1 FROM rr_members WHERE rr_id = ? AND email = ?", [id, user.username]
)).length > 0;
if (!isAuthor && !["admin", "rr-manager"].includes(user.role)) {
  return c.json({ error: "Forbidden" }, 403);
}
```

The longer-term fix is Part 2's move of the role model into Unity Catalog groups (§2.5), so authorisation stops living in a TypeScript object literal. The two lines above should not wait for that.

---

### 1.3 F-02 — Unauthenticated `/debug` endpoint · Critical

`server/app.ts:31` registers `/debug` between the CORS middleware and the `app.route()` mounts. Hono matches in registration order, so no guarded router is reached and no authentication applies. Its own comment reads *"Temporary diagnostic — remove after confirming env vars + DB reach the server."*

It returns the workspace host, warehouse ID, schema name, a masked token prefix and suffix, and the live result of `SELECT 1 AS ok` executed against the warehouse.

Token masking limits direct credential theft; the rest still matters. An unauthenticated caller learns the exact workspace hostname and warehouse ID for targeting, and gains an availability oracle — repeated calls report whether the warehouse is up, cold, or failing, and **each call executes a real billable query on it**. That last property makes it an unauthenticated cost-amplification vector as well as a disclosure one.

The endpoint is reachable on both production targets: `vercel.json` rewrites `/health` and the API prefixes to the same handler, and the Databricks App serves the same `app.ts`.

R1 rates this Medium. Given it is unauthenticated, reachable on both targets, and drives billable warehouse queries, **High is the correct rating** — and the remediation is a single deletion, so severity debate should not delay it.

**Fix.** Delete the handler. If a diagnostic is genuinely wanted, re-add it behind `requireAuth` + `requireRole("admin")` and drop the live SQL probe — `/health` already covers liveness.

---

### 1.4 F-03 — Unbounded statement-poll loop · High

`server/db/client.ts:59`:

```ts
async function pollStatement(id: string): Promise<StatementResult> {
  for (;;) {
    await new Promise(r => setTimeout(r, 500));
    const res = await fetch(`https://${HOST}/api/2.0/sql/statements/${id}`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    const data: StatementResult = await res.json();
    const { state } = data.status;
    …
  }
}
```

Two defects:

- **No termination bound.** No attempt cap, no wall-clock deadline. A statement that stays `PENDING` — a queued query behind a cold or saturated warehouse — polls forever. On the long-lived Databricks App this leaks a pending request indefinitely; on Vercel it is a hung, billed function until the platform kills it.
- **No `res.ok` check before `res.json()`.** On a 5xx or a 429 from the Statements API, `data.status` is `undefined` and destructuring `state` throws an opaque `TypeError: Cannot destructure property 'state' of undefined`, surfacing to the user as a generic 500 with no indication that the warehouse rejected the poll.

This interacts directly with `SCALING_AUDIT.md` #1. If the warehouse behind `DATABRICKS_SQL_PATH` is Pro/Classic — which #1 argues from the documented 2–5 minute cold-start figure — then `PENDING` polls lasting minutes are the *normal* path after idle, not an edge case.

**Fix.** Bound the loop and check the response:

```ts
const DEADLINE_MS = 120_000;
const started = Date.now();
for (;;) {
  if (Date.now() - started > DEADLINE_MS) {
    await fetch(`https://${HOST}/api/2.0/sql/statements/${id}/cancel`,
                { method: "POST", headers: { Authorization: `Bearer ${TOKEN}` } })
      .catch(() => {});
    throw new Error(`Statement ${id} exceeded ${DEADLINE_MS}ms`);
  }
  await new Promise(r => setTimeout(r, 500));
  const res = await fetch(…);
  if (!res.ok) throw new Error(`Statement poll HTTP ${res.status}: ${await res.text()}`);
  …
}
```

Cancelling on timeout matters — abandoning the poll without it leaves the statement running and billing on the warehouse.

---

### 1.5 F-04 — A documented security control that does not exist · High

`SOLUTIONS_DESIGN.md` §10.1 states:

> HS256 (current default) — **server refuses to start with a secret under 32 chars.**

`server/middleware/auth.ts:8-13` does the opposite, deliberately:

```ts
if (!_publicKey && (!_secret || _secret.length < 32)) {
  // Don't crash — let the server start so health checks pass.
  // All JWT operations will fail until a real secret is injected.
  console.error("WARN: JWT_SECRET not set or too short — auth will be broken.");
}
export const JWT_SECRET: string = _secret ?? "";
```

The comment is honest about the tradeoff, and the motivation — keeping health checks green — is a real operational concern on Databricks Apps. But the resulting behaviour is fail-open at the process level: a misconfigured deploy reports healthy and serves traffic with authentication broken, rather than failing loudly at boot.

The security issue is the **divergence**, not the choice. A control that appears in the threat model and the security architecture section, and that reviewers will assume is enforced, does not exist. That is worse than a documented gap, because nobody is looking for it.

**Fix — pick one and make the docs match:**

- **Fail closed (preferred).** Throw on startup. `/health` failing is the correct signal for a deploy with no usable signing key; a healthy app that cannot authenticate anyone is a worse outcome than a red health check.
- **Keep fail-open.** Then amend §10.1 to say so, and add a startup gate so `/auth/login` returns `503` rather than `500` while the secret is unusable — mirroring the existing `dbReady` pattern in `server/db/ready.ts`.

The same section's RS256 claim needs a similar note. `verifyToken` at `:31-41` falls back to HS256 whenever RS256 verification fails, which is correct for a migration window but means **RS256 confers no security benefit until HS256 verification is removed** — until then the weaker algorithm defines the trust boundary. R5 rates this "Low today," which is right; the documentation should just be explicit that the rollout is not self-completing.

---

### 1.6 F-05 — Test affordance reachable from production config · Medium

`server/routes/auth.ts:20-22`:

```ts
const loginLimiter = rateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: process.env.E2E === "1" ? 10000 : 10,
```

A single environment variable raises the brute-force ceiling by three orders of magnitude. `playwright.config.ts:24` sets it legitimately for the local E2E server, so the mechanism is doing its job — the problem is that nothing prevents `E2E=1` reaching a Databricks App or Vercel environment, and no startup log announces that the limiter is relaxed.

**Fix.** Gate on a value that cannot plausibly be set in production, and make it loud:

```ts
const relaxed = process.env.E2E === "1" && process.env.NODE_ENV !== "production";
if (relaxed) console.warn("SECURITY: login rate limit relaxed for E2E — never in prod");
```

---

### 1.7 F-06 — Tracing cannot be re-enabled by removing the flag alone · Medium

`SCALING_AUDIT.md` #7 flags as **Unverified** whether MLflow's tracing SDK still exports synchronously, and recommends investigating before building scaling infrastructure. Two concrete findings close part of that question.

**First, there is a second blocker beyond the flag.** `rr-agent/observability.py:25-29` calls:

```python
import mlflow
mlflow.set_tracking_uri("databricks")
mlflow.set_experiment(…)
mlflow.langchain.autolog()
```

`requirements.txt` pins **`mlflow-skinny>=2.9`**. Skinny is the dependency-light client and does not ship the `mlflow.langchain` flavour module. The call raises `AttributeError` (or `ModuleNotFoundError`), and is then swallowed by the bare handler at `:30`:

```python
except Exception:
    logger.exception("MLflow tracing setup failed — continuing without tracing")
```

So removing `DISABLE_TRACING=1` from `app.yaml` would produce a system that *appears* to have tracing enabled, logs one exception at startup, and silently emits nothing. Anyone verifying the fix by checking that the flag is gone would conclude it worked.

**Second, async export is now a supported configuration.** MLflow exposes `MLFLOW_ENABLE_ASYNC_TRACE_LOGGING`, which moves trace export off the request path — the specific failure mode §9.7 records as the reason tracing was disabled.

**Fix — all three parts, or none of them works:**

1. Swap `mlflow-skinny` for full `mlflow` in `requirements.txt`.
2. Set `MLFLOW_ENABLE_ASYNC_TRACE_LOGGING=true` in `app.yaml`.
3. Remove `DISABLE_TRACING=1`.

Then narrow the `except Exception` to log at `error` level with an explicit "tracing is OFF" marker, so a future failure is visible rather than inferred. Verify by confirming traces actually land in the MLflow experiment — not by confirming the flag is absent.

This unblocks `SCALING_AUDIT.md` #7, which is that document's stated prerequisite for measuring #1, #4, #5, and #6 with real numbers.

---

### 1.8 F-07 — Parameter type fidelity · Low

`server/db/client.ts:73-87` builds every bound parameter as:

```ts
parameters.push({ name, value: String(v), type: typeof v === "number" ? "LONG" : "STRING" });
```

Two consequences. Booleans persist as the strings `"true"` / `"false"`, which is why call sites carry manual coercion — `regularised_by_tops: Number(row.regularised_by_tops) !== 0` at `rrs.ts:73`. And `null` is spliced into the statement as a literal `NULL` token rather than bound, because the REST API has no null parameter type.

Neither is exploitable — the `NULL` splice is a fixed literal, not attacker-controlled, so SQL injection is not in play and §10.3's "parameterized queries throughout" holds. It is a correctness and maintainability cost: type fidelity is preserved by convention at each call site rather than by the layer that should own it. Part 2 removes this entirely, since a real Postgres driver binds native types.

---

## Part 2 — Databricks-native target architecture

### 2.1 Organising principle

The current design uses one store for two workloads. `SOLUTIONS_DESIGN.md` §19 defends the Statements REST API against JDBC on the grounds that a driver *"doesn't bundle into a serverless Function"* and that REST *"keeps the data plane identical across both deploy targets."* Both are true, and both are consequences of the dual-hosting decision (R4) rather than properties of the data layer. Resolve the hosting ambiguity and the constraint dissolves.

The target is a **split data plane**:

- **Lakebase (managed Postgres)** owns operational writes — transactional, pooled, millisecond point lookups, enforced foreign keys.
- **Delta + Unity Catalog** own history, audit, and analytics, fed asynchronously by CDC.
- **No arrow into Delta sits on a user's request path.**

This is not a new dependency. `DATABRICKS_ARCHITECTURE.md` §2.5 already names Lakebase as the intended home for agent checkpoints, and `SCALING_AUDIT.md` #3 already proposes it for the rate limiters — *"one durable store for both problems rather than adding a second dependency."* Part 2 extends the same instance to the application tables.

**On atomicity — an important correction.** `SCALING_AUDIT.md` #2 establishes that Databricks SQL supports non-interactive `BEGIN ATOMIC … END` compound statements through the stateless Statement Execution API, so the blanket claim that transactions are impossible on the current substrate is wrong. That finding stands and its recommendation should ship first: it fixes R3 without a migration, gated behind #8's CI work. Lakebase is the structural answer for the remaining properties `BEGIN ATOMIC` does not provide — DDL in transactions, foreign keys, pooled connections, read latency, and `LISTEN/NOTIFY`.

---

### 2.2 Technology mapping

| Concern | Current | Target | Findings resolved |
|---|---|---|---|
| Operational store | Delta via Statements REST | Lakebase (managed Postgres) | F-03, F-07, R3, #4 |
| Analytics & audit | Same Delta tables | Delta + UC, fed by CDC | Separates read path from write path |
| Agent checkpoints | `MemorySaver` | `AsyncPostgresSaver` on Lakebase | R6 |
| Rate limit / thread ownership | Process-local dicts | Lakebase tables + AI Gateway | R2, #3 |
| Agent runtime | FastAPI on Databricks Apps | Mosaic AI Agent Framework endpoint | Blocking proxy, §9.6 |
| Agent tools | `uc.py` raw SQL over HTTP | Unity Catalog Functions | Governance, testability |
| Grounding | `ILIKE '%keyword%'` | Vector Search Delta Sync Index | Semantic recall |
| LLM access | Direct endpoint call | Model Serving behind AI Gateway | R2, fallbacks, budgets |
| Observability | `DISABLE_TRACING=1` | MLflow async tracing + Agent Evaluation | F-06, #7 |
| Async work | 60s blocking proxy | Lakebase queue + `LISTEN/NOTIFY` → SSE | §9.6, #5 |
| Service auth | PAT fallback | Service principals, OAuth M2M, OBO | Static token removal |
| Hosting | Vercel + Databricks Apps | Databricks Apps primary, Vercel preview | R4 |
| Authorisation | `STAGE_ROLES` object literal | UC groups + row filters | F-01 |

---

### 2.3 Target topology

```mermaid
flowchart TB
    subgraph BROWSER["Browser"]
        SPA["React SPA — TanStack Query + EventSource"]
    end

    subgraph APPS["Databricks Apps"]
        API["rr-portal · Hono API<br/>requireAuth · requireRole · owner predicates"]
        SSE["SSE fan-out — pg LISTEN/NOTIFY"]
    end

    subgraph SERVING["Mosaic AI Model Serving"]
        GW["AI Gateway<br/>rate limits · fallback · payload logging"]
        AGENT["rr-agent-v2 — Agent Framework + LangGraph"]
        LLM["Foundation Model endpoint"]
    end

    subgraph LB["Lakebase — Managed Postgres"]
        OLTP[("rrs · stages · members<br/>chat · notifications")]
        CKPT[("langgraph_checkpoints")]
        QUEUE[("agent_turns queue")]
    end

    subgraph UC["Unity Catalog"]
        DELTA[("Delta — rr_history<br/>arb_decisions · deploy_logs")]
        VS[("Vector Search — Delta Sync Index")]
        TOOLS["UC Functions<br/>find_similar_rrs · resolve_tables"]
    end

    MLF["MLflow 3 — async traces · Agent Evaluation"]

    SPA -->|"REST · JWT"| API
    SPA -->|"one SSE stream"| SSE
    API -->|"ACID txn · pooled"| OLTP
    API -->|"enqueue · returns 202"| QUEUE
    QUEUE -->|"claim turn"| AGENT
    SSE -.->|"NOTIFY on completion"| OLTP

    AGENT --> GW --> LLM
    AGENT -->|"checkpoint every interrupt"| CKPT
    AGENT -->|"invoke"| TOOLS
    TOOLS -->|"similarity query"| VS
    VS -.->|"continuous sync"| DELTA
    OLTP -.->|"CDC · off write path"| DELTA
    AGENT -.->|"trace async"| MLF
    GW -.->|"payload log"| MLF

    classDef db fill:#3A2A12,stroke:#E2861C,color:#F6DDB0;
    classDef ai fill:#241A33,stroke:#9B6FD6,color:#DCCBF2;
    class OLTP,CKPT,QUEUE,DELTA,VS db;
    class GW,AGENT,LLM,MLF ai;
```

Solid arrows are request-path; dashed arrows are asynchronous and never block a user. The two changes that matter most: the API returns `202` on enqueue rather than holding a connection for the whole generation, and every arrow into Delta is now dashed.

---

### 2.4 Eliminating the blocking agent path

`server/routes/agents.ts:35` holds an open connection for the full LLM generation, bounded by `AbortSignal.timeout(60_000)`. The inline comment is accurate about intent — the bound covers time-to-first-byte, and `/chat` and `/validate` *"buffer a full LLM call before responding, which can take 30s+."*

The consequences compound. Each in-flight turn pins one invocation for tens of seconds. At 61s the client gets a 504 with no partial result and no handle to resume from, so a retry pays full cost again. And because the app idles down — `databricksAuth.ts:37` documents *"rr-agent (Databricks Apps) auto-stops when idle"* — the first request after idle spends part of its budget on container start. `wakeAgentApp()` exists to hide exactly this.

Lakebase is real PostgreSQL, so the queue needs no external broker:

```sql
-- 1. API enqueues, commits, returns 202 immediately
INSERT INTO agent_turns (turn_id, thread_id, user_id, payload, status)
VALUES ($1, $2, $3, $4, 'queued');

-- 2. Worker claims exactly one turn — correct across replicas
UPDATE agent_turns SET status = 'running', claimed_by = $1
WHERE turn_id = (
  SELECT turn_id FROM agent_turns
  WHERE status = 'queued'
  ORDER BY created_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING *;

-- 3. Completion and wake-up in one transaction
UPDATE agent_turns SET status = 'done', result = $2 WHERE turn_id = $1;
NOTIFY agent_turn_done, $1;
```

`FOR UPDATE SKIP LOCKED` is what makes multi-replica workers correct without a coordinator — the property the in-memory design cannot express at any replica count above one. The SPA holds a single `EventSource` and receives a push, replacing three polling intervals with one idle socket.

**Sequencing note.** `SCALING_AUDIT.md` #5 rates the polling cost immaterial at 7 users and says hold — correct, and this does not override it. The justification for this change is the **blocking proxy** and **thread-ownership correctness**, not polling cost; replacing polling is a free consequence, not the reason.

---

### 2.5 Authorisation in Unity Catalog

Today the role model lives in a TypeScript object literal:

```ts
export const STAGE_ROLES: Record<string, string[]> = {
  privacy: ["privacy"], "rr-team": ["rr-team", "rr-manager"], tops: ["tops"],
};
```

The target maps the seven personas onto account groups and enforces at the data layer, so F-01's class of bug becomes unrepresentable — a missing predicate in a route no longer grants access, because the row filter still applies.

```sql
CREATE OR REPLACE FUNCTION rr_portal.ai.rr_row_filter(
  owning_team STRING, classification STRING
) RETURN
      is_account_group_member('rr-admins')
   OR is_account_group_member('rr-privacy')
   OR classification <> 'restricted'
   OR is_account_group_member(owning_team);

ALTER TABLE rr_portal.ai.rr_history
  SET ROW FILTER rr_portal.ai.rr_row_filter ON (owning_team, classification);

CREATE OR REPLACE FUNCTION rr_portal.ai.mask_privacy_flags(flags ARRAY<STRING>)
  RETURN CASE WHEN is_account_group_member('rr-privacy') THEN flags
              ELSE array('[redacted]') END;

ALTER TABLE rr_portal.ai.rr_history
  ALTER COLUMN privacy_flags SET MASK rr_portal.ai.mask_privacy_flags;
```

**On-Behalf-Of-User is what makes this work.** Databricks Apps forwards the caller's identity as `x-forwarded-access-token`, so UC evaluates filters and masks against the *actual user* rather than the app's service principal. Without OBO, every query runs as one principal and row filters are decorative. This also removes the PAT fallback at `databricksAuth.ts:15`, which exists only to serve the Vercel path — demoting Vercel to preview (R4) retires it.

---

### 2.6 Vector Search and agentic RAG

`rr-agent/uc.py:29-31` extracts words of four or more letters, drops nine stopwords, and runs `table_name ILIKE '%kw%'`. A brief about "customer churn propensity" will not match `cust_attrition_scores`. The duplicate check at `:67-74` uses `lower(title) LIKE`, so two teams describing the same release in different words see no collision — defeating the dedup feature's purpose.

**Step 1 — curate a retrieval table.** One row per historical RR, denormalised so a retrieved chunk carries decision context, and carrying the governance columns §2.5 filters on.

```sql
CREATE TABLE rr_portal.ai.rr_history (
  rr_id           STRING NOT NULL,
  rr_type         STRING,
  owning_team     STRING,
  classification  STRING,          -- public | internal | restricted
  contains_pii    BOOLEAN,
  outcome         STRING,          -- approved | rejected | withdrawn
  arb_decision    STRING,
  privacy_flags   ARRAY<STRING>,
  source_tables   ARRAY<STRING>,
  target_tables   ARRAY<STRING>,
  deployed_at     TIMESTAMP,
  rr_document     STRING NOT NULL  -- the embedded column
) TBLPROPERTIES (delta.enableChangeDataFeed = true);
```

Change Data Feed is not optional — Delta Sync uses it for incremental propagation. Without it the index can only be rebuilt wholesale.

**Step 2 — create the index.** `TRIGGERED` suits a corpus that changes on RR completion rather than continuously; `CONTINUOUS` is the upgrade if freshness becomes user-visible.

```python
from databricks.vector_search.client import VectorSearchClient

VectorSearchClient().create_delta_sync_index(
    endpoint_name           = "rr-portal-vs",
    index_name              = "rr_portal.ai.rr_history_idx",
    source_table_name       = "rr_portal.ai.rr_history",
    pipeline_type           = "TRIGGERED",
    primary_key             = "rr_id",
    embedding_source_column = "rr_document",
    embedding_model_endpoint_name = "databricks-gte-large-en",
    columns_to_sync = ["rr_id", "outcome", "arb_decision", "privacy_flags",
                       "owning_team", "classification", "contains_pii",
                       "source_tables", "target_tables"],
)
```

**Step 3 — refresh on completion.** A Databricks Workflow triggered by table update on `rr_history` calls `index.sync()`. No cron, no polling.

> **Governance subtlety worth stating explicitly.** A Vector Search index is a *materialised copy*. Row filters and column masks on `rr_history` do **not** automatically govern queries against `rr_history_idx`. Assuming they do is a common way a RAG system leaks — the source is locked down, the index answers freely, and nothing in the access logs looks unusual. Mitigate with all three: build the sync source from a governed **view** so restricted rows never enter the index; pass `filters_json` derived from verified JWT claims, never from client input; and run retrieval through a UC Function under OBO so UC evaluates the filter for the real caller.

**Tools as UC Functions.** Registering retrieval in the catalog rather than in `uc.py` means the tool is governed by the same grants as the data, callable and testable from a SQL cell without starting the agent, and versioned in the catalog rather than in application code.

```sql
CREATE OR REPLACE FUNCTION rr_portal.ai.find_similar_rrs(
  brief STRING COMMENT 'Plain-English description of the proposed release',
  k     INT    DEFAULT 5
)
RETURNS TABLE (rr_id STRING, outcome STRING, arb_decision STRING,
               privacy_flags ARRAY<STRING>, score DOUBLE)
COMMENT 'Finds historical release requests semantically similar to the brief.
         Use before drafting, to surface prior ARB rejections and privacy
         findings on comparable workloads.'
RETURN
  SELECT rr_id, outcome, arb_decision, privacy_flags, search_score
  FROM   VECTOR_SEARCH(
           index       => 'rr_portal.ai.rr_history_idx',
           query_text  => find_similar_rrs.brief,
           num_results => find_similar_rrs.k
         );
```

The `COMMENT` is load-bearing: Agent Framework passes it to the model as the tool description, so it is prompt text, not documentation — it should say *when* to call the tool, not merely what it does.

```python
from databricks_langchain import (
    ChatDatabricks, UCFunctionToolkit, VectorSearchRetrieverTool
)

llm = ChatDatabricks(endpoint="rr-agent-gateway")   # AI Gateway route

toolkit = UCFunctionToolkit(function_names=[
    "rr_portal.ai.find_similar_rrs",
    "rr_portal.ai.resolve_tables",
    "rr_portal.ai.check_duplicate_rr",
])

history = VectorSearchRetrieverTool(
    index_name       = "rr_portal.ai.rr_history_idx",
    tool_name        = "search_rr_history",
    tool_description = "Semantic search over completed release requests.",
    num_results      = 5,
)

TOOLS = toolkit.tools + [history]
```

**What the developer experiences.** Three behaviours keyword grounding cannot produce:

- *Prior art* — "Three similar releases shipped. `RR-2025-812` covered the same two source tables and was approved in four days."
- *Schema linkage* — "You wrote `upi_txn`. UC has `retail.upi_transactions`, owned by Payments, tagged PII. Last touched by `RR-2025-441`."
- *Rejection memory* — "ARB rejected `RR-2025-118`, a near-identical geo-enrichment workload, for missing retention justification. That field is empty in your draft."

The third changes behaviour. It moves a rejection from something discovered after a week in review to something surfaced during drafting — the actual mechanism by which §2.4's "stakeholder response delays" get shorter.

---

### 2.7 `rr-agent-v2` state machine

```mermaid
stateDiagram-v2
    direction TB

    [*] --> retrieve

    state "retrieve — Vector Search + UC tools" as retrieve
    state "draft_all — grounded generation" as draft_all
    state "prior_art_check — compare vs history" as prior
    state "review_loop — interrupt per section" as review
    state "compact — fold older turns" as compact
    state "evaluate — MLflow judges" as evaluate
    state "persist — write to Lakebase" as persist

    retrieve --> draft_all : similar RRs, resolved<br/>tables, ARB precedents
    draft_all --> prior
    prior --> review : attach warnings<br/>to affected sections

    review --> review : edit / message
    review --> compact : threshold exceeded
    compact --> review

    review --> evaluate : all sections accepted
    evaluate --> review : groundedness below bar
    evaluate --> persist : passes

    persist --> [*] : RR committed,<br/>checkpoint durable

    note right of review
      interrupt() — human gate.
      Checkpointed to Lakebase via
      AsyncPostgresSaver, so it
      survives restart and idle-down.
    end note
```

Three additions to the current graph: `retrieve` replaces keyword grounding with semantic recall, `prior_art_check` turns retrieved history into section-level warnings, and `evaluate` makes quality a gate rather than an offline report. Every `interrupt()` now checkpoints to Lakebase — the change that makes §9.1's human-in-the-loop guarantee real rather than aspirational, since today R6 means a reviewer who accepts four of five sections and goes to lunch loses the draft.

---

### 2.8 Ecosystem capabilities

**Unity Catalog** — UC Functions as governed, versioned tools; RLS/CLS replacing `STAGE_ROLES` as the source of truth; `system.access.audit` providing the "who approved what and when" record §2.5 asks for at platform level; `system.billing.usage` for per-endpoint cost attribution; `system.information_schema.column_tags` driving automated PII detection during drafting; table lineage answering the impact-analysis question `ImpactApprovalPage` currently asks a human to answer from memory.

**Mosaic AI** — Agent Framework via the `ChatAgent` interface, logged with `mlflow.pyfunc.log_model`, registered in UC, deployed with `agents.deploy()`, which provisions a scaling endpoint and retires the bespoke proxy in `agents.ts`. Agent Bricks suits the *validation* path specifically, since auditing a filled draft against policy is bounded and well-specified. AI Gateway carries four findings at once: per-principal rate limiting replaces `_rate_buckets` (R2/#3), fallback models absorb endpoint outages that today surface as raw errors, usage tracking gives budget attribution, and guardrails add PII detection on the inference path.

> Keep pay-per-token serving. `SCALING_AUDIT.md` #6 verifies it is correctly sized against Llama-3.3-70B's published limits and explicitly warns against "helping scale" with provisioned throughput. Nothing here changes that.

**Lakebase** — operational store, agent checkpoints (`AsyncPostgresSaver`, code path already present at `app.py:72`, needs only `DATABASE_URL` in `app.yaml`), and coordination primitives: `FOR UPDATE SKIP LOCKED` for the queue, `LISTEN/NOTIFY` for SSE fan-out, a rate-limit table with a unique constraint. One instance for all three, per #3's reasoning.

**Vector Search** — Delta Sync index with managed embeddings; hybrid semantic-plus-keyword search, because identifiers like `RR-2025-812` and exact table names need lexical matching that pure embeddings handle poorly; filtered retrieval over a governed view.

**MLflow 3 & Agent Evaluation** — async tracing per F-06's three-part fix; built-in judges for groundedness, relevance, safety, and guideline adherence, plus a custom scorer for RR policy. Every human `accept` or `edit` in the review loop is already a labelled example — capturing them turns normal use into a regression suite that grows on its own.

**Workflows & Asset Bundles** — triggered jobs on table update for index refresh and CDC; serverless jobs for nightly evaluation and the compensating-cleanup sweep R3 needs until every write is transactional. Extend the existing `databricks.yml` — already sound — to declare the Lakebase instance, Vector Search endpoint, UC Functions, serving endpoint, and Workflows as bundle resources. Add `dev` and `prod` targets with distinct catalogs; the bundle currently defines only `default`, so there is no environment separation.

---

## Sequencing

Part 2 is a migration, not a rewrite. The React SPA, the Hono route structure, the role model, and the LangGraph graph all survive; what changes is the substrate beneath them.

| Phase | Work | Gate |
|---|---|---|
| **0 — this week** | Delete `/debug` (F-02). Add `requireRole` + author predicate to `/rrs` (F-01). Bound `pollStatement` (F-03). | None — independent, single commits |
| **1 — config** | Confirm warehouse type, switch to Serverless (`SCALING_AUDIT.md` #1). Fix the three-part tracing chain (F-06). Resolve F-04 and F-05. | None |
| **2 — gate** | Make `test-backend` and `type-check` blocking (#8). | Requires CI Databricks secrets |
| **3 — atomicity** | `BEGIN ATOMIC … END` for the `POST /rrs` core write (#2). | Phase 2 |
| **4 — substrate** | Lakebase for app tables, checkpoints, queue, rate limits. Declare Databricks Apps primary; demote Vercel (R4). | Phase 3 |
| **5 — agent** | Agent Framework, UC Function tools, Vector Search, Agent Evaluation. | Phase 4 |

Phase 0 does not depend on anything and should not wait for the rest. Phases 1–3 are already this repo's own recommendations, unchanged. Phases 4–5 are the only genuinely new build, and are the only part that should be re-justified against actual volume — everything before them is repair.

---

*Findings verified against the repository as read, not inferred from the design document. Five findings (F-01, F-03, F-04, F-05, F-07) have no counterpart in `SOLUTIONS_DESIGN.md` or `SCALING_AUDIT.md`; two of those (F-01, F-04) contradict claims §10.2 and §10.1 make respectively. F-06 resolves the **Unverified** item in `SCALING_AUDIT.md` #7.*
