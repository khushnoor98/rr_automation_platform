# RR Portal — Databricks Architecture & Functionality Rationale

This documents what the RR Portal actually runs on today and why each piece landed on the
Databricks component it did. It is not a migration proposal — persistence, the AI subsystem,
and one of the two hosting targets are already Databricks-native. Scope and detail are
cross-referenced against `docs/SOLUTIONS_DESIGN.md` (§4–9, §19) and `docs/SCALING_AUDIT.md`;
where this doc adds a claim not already in those, the source file/line is cited directly.

---

## 1. Architecture diagram

```mermaid
flowchart TB
    subgraph Users["7 roles"]
        U["developer · pdm · rr-team · privacy · tops · rr-manager · admin"]
    end

    subgraph Frontend["React SPA (Vite build)"]
        SPA["Dashboard · RR Form/Document · Approvals · Admin"]
    end

    subgraph Host1["Hosting target 1 — Vercel"]
        VF["api/handler.mjs\nesbuild bundle of server/vercel.ts"]
    end

    subgraph Host2["Hosting target 2 — Databricks Apps (databricks.yml)"]
        RRP["rr_portal app\nsame Hono backend, long-lived Node process"]
        RRA["rr_agent app\nFastAPI + LangGraph, uvicorn"]
    end

    subgraph DBX["Databricks Workspace"]
        WH[("SQL Warehouse\nDelta tables, schema rr_portal")]
        UC["Unity Catalog\ntable-name + duplicate-RR grounding"]
        MS["Model Serving\nLLM inference"]
        LB[("Lakebase (Postgres)\nLangGraph checkpointer — optional")]
    end

    subgraph CI["GitHub Actions"]
        GH["type-check · test-* · build"]
        Bundle["databricks bundle deploy"]
    end

    U --> SPA
    SPA -->|HTTPS| VF
    SPA -->|HTTPS| RRP
    VF -->|SQL Statements REST API| WH
    RRP -->|SQL Statements REST API| WH
    VF -->|"/agents/* proxy, server-to-server token"| RRA
    RRP -->|"/agents/* proxy, server-to-server token"| RRA
    RRA -->|inference| MS
    RRA -->|grounding query, 15s timeout, best-effort| UC
    RRA -.->|checkpoints, if DATABASE_URL set — not wired in prod| LB

    GH -->|on push to main| Bundle
    Bundle -->|deploys| RRP
    Bundle -->|deploys| RRA

    classDef db fill:#3A2A12,stroke:#E2861C,color:#F6DDB0;
    classDef optional fill:#12161D,stroke:#5B6472,color:#93A0B4,stroke-dasharray: 4 3;
    class WH,UC,MS db;
    class LB,Bundle optional;
```

Both hosting targets are live simultaneously (`rr-agent/app.yaml`'s `ALLOWED_ORIGINS` lists both
domains) — there is no declared primary (Risk **R4**, `SOLUTIONS_DESIGN.md` §14). Everything
under **Databricks Workspace** is shared by both hosting targets; only Vercel vs. Databricks
Apps changes for the frontend/API layer, not where the data or the AI subsystem lives. Lakebase
is drawn dashed because `rr-agent/app.yaml` doesn't currently set `DATABASE_URL` — the
checkpointer code path exists (`graph.py`) but production runs on in-memory `MemorySaver`
(Risk **R6**).

---

## 2. Functionality → Databricks component, and why

### 2.1 Application data (RRs, stages, teams, notifications, chat, ARB, approval requests)
**Selected:** Databricks SQL Warehouse, Delta tables in the `rr_portal` schema, accessed only
through the SQL **Statements REST API** (`POST /api/2.0/sql/statements`) — never JDBC/ODBC.
`server/db/client.ts:22-57` builds every query as a raw parameterized HTTP call.

**Why:** The backend has to run identically as (a) a long-lived Node process on Databricks Apps
and (b) a bundled Vercel serverless Function. A JDBC/ODBC driver holds a stateful connection
that doesn't survive a serverless cold start or bundle cleanly into a Function; the stateless
REST API does both, at the cost of per-call HTTP overhead instead of a pooled connection
(`SOLUTIONS_DESIGN.md` §19). This is the one decision everything else about the persistence
layer follows from — including why there's no multi-statement transaction (§10.5, Risk **R3**):
the REST API has no interactive `BEGIN`/`COMMIT` session to hold open across calls.

**Schema shape:** `rrs.form_data` is stored as a single JSON blob rather than normalized
columns, because the RR Form/Document schema differs per RR type (Normal/Minor/Bug-Fix) and
changes without a migration (`SOLUTIONS_DESIGN.md` §7.2). The cost is explicit and accepted:
no server-side filtering on individual form fields.

### 2.2 Approval-chat messages
**Selected:** Same SQL Warehouse tables as above; delivered to the client via 5-second React
Query polling, not push.

**Why:** SSE was already built and working for the AI agent's `/agents/stream` endpoint, so it
wasn't ruled out for lack of a working example — it was rejected because a push channel needs a
pub/sub layer or sticky per-connection state across instances, and polling ships correctly with
neither (`SOLUTIONS_DESIGN.md` §19). `SCALING_AUDIT.md` #5 revisits this: Databricks Apps'
horizontal-scaling session affinity (best-effort, reassigns on deploy/crash) makes SSE viable
now if volume ever justifies it — held for now because at 7 users the aggregate polling load is
under 1 req/s against the Statements API.

### 2.3 AI drafting & validation (`rr-agent`)
**Selected:** A separate Python microservice (FastAPI + LangGraph) calling **Databricks Model
Serving**, not an in-process call from the Node backend.

**Why:** This is the one place a real service boundary was justified — Python has the LangGraph
ecosystem the Node backend doesn't, and the agent's LLM calls are long-running enough (human-in-
the-loop `interrupt()` per section) to want their own runtime and timeout budget rather than
blocking the main API (`SOLUTIONS_DESIGN.md` §19, §9.6). It is deliberately restricted to never
write to the app database directly — every drafted field comes back as `fields` in the response
and the frontend applies it, keeping the human-accept gate real rather than advisory
(`graph.py`'s `review_loop` node, §9.1, §9.3).

Model Serving itself is pay-per-token (`rr-agent/app.yaml:17-18`, no provisioned-throughput
config), which `SCALING_AUDIT.md` #6 confirms is correctly sized for 7 users against
Llama-3.3-70B's published QPH limits — explicitly flagged as "don't fix this."

### 2.4 Grounding (duplicate-RR detection, real table names)
**Selected:** Unity Catalog queries from `rr-agent/uc.py`, called from the `ground` LangGraph
node before drafting starts.

**Why:** Without this, the agent would draft from the LLM's guess at table/column names instead
of what's actually in the warehouse — exactly the "manually cross-referencing systems" failure
mode the portal exists to remove (§2.1, problem #3). It's wired as best-effort with a 15s
timeout that degrades to empty results rather than blocking drafting (§9.3, §11.1) — grounding
that fails shouldn't be able to take down the one feature (drafting) it's meant to improve.

### 2.5 Agent state / conversation checkpoints
**Selected (available, not active):** Lakebase, Databricks' managed Postgres, via LangGraph's
`AsyncPostgresSaver` — gated behind `DATABASE_URL` being set.

**Why Lakebase specifically:** `rr-agent` already had the `AsyncPostgresSaver` pattern wired for
exactly this; Databricks has no first-party managed Redis-equivalent, and Lakebase is the
documented pattern for this kind of agent/app state (`SCALING_AUDIT.md` #3, citing
`docs.databricks.com/aws/en/oltp/projects/state-management`). **Why it's not live:** `app.yaml`
doesn't set `DATABASE_URL`, so production runs on in-process `MemorySaver` — conversation state
is lost on restart (Risk **R6**, rated Low-Medium because current volume tolerates it). The same
Lakebase instance is also the proposed home for the in-memory rate limiters
(`server/routes/auth.ts:18-25`, `rr-agent/app.py:62,102`) if instance count ever goes above 1 —
one durable store for both problems rather than adding a second dependency.

### 2.6 Hosting — Databricks Apps (`rr_portal` + `rr_agent`)
**Selected:** Both services deploy as Databricks Apps resources in one Asset Bundle
(`databricks.yml`), alongside an independent Vercel deployment of the same frontend/backend
code.

**Why Databricks Apps at all, given Vercel already hosts the frontend:** it's a long-lived
process co-located with the SQL Warehouse and the AI service — no cross-cloud network hop for
every query, and it's the only target that can run `rr-agent`'s Python/uvicorn process at all
(Vercel's Node backend reaches `rr-agent` as an external service either way). **Why keep Vercel
too, instead of consolidating:** Vercel's edge CDN gives faster static-asset delivery than
Databricks Apps offers for the SPA build. The accepted cost is real: two independent deploy
paths with no declared primary or documented failover order (Risk **R4**,
`SOLUTIONS_DESIGN.md` §19, §6.1).

### 2.7 Cross-service auth (Node backend ↔ `rr-agent`)
**Selected:** The browser never calls `rr-agent` directly. `server/routes/agents.ts` proxies
every `/agents/*` call server-to-server, attaching a service token while forwarding the caller's
JWT unchanged (§9.6).

**Why:** `rr-agent`'s own origin sits behind Databricks' OIDC login when deployed as a Databricks
App — a browser `fetch()` can't complete that login flow, only a server-to-server call with a
pre-provisioned token can. This is the same proxy shape used for every other Databricks-backed
capability in this document: the portal stays the single front door; Databricks does the
specialized work behind a server-to-server hop.

### 2.8 Secrets & deploy-time config
**Selected:** A named Databricks secret scope (`rr-portal`), referenced by both app resources in
`databricks.yml:50-90` (`jwt-secret`, `databricks-token`, `sql-path`, `databricks-host`) and
pulled at deploy time — nothing committed to the repo (`.env` gitignored,
`.env.example` documents keys without values, §10.6).

**Why:** Both Databricks Apps need the same warehouse credentials and a shared JWT secret (so a
token issued by one is valid against the other, §10.1) without either service holding the
other's plaintext secret in source. A single scope, read-only-scoped per resource, is the
smallest surface that satisfies both.

### 2.9 CI/CD
**Selected:** GitHub Actions runs type-check/tests/build, then `databricks bundle deploy`
followed by `databricks bundle run` for both apps (`docs/diagrams/deployment-sequence.mmd`).
Vercel deploys independently via its own git integration, outside this pipeline.

**Why one pipeline deploys only one of the two targets:** the Databricks Asset Bundle is the
only mechanism that can deploy `rr-agent`'s Python service, so it owns that half; Vercel's
native git integration already does its half without needing GitHub Actions in the loop. The
accepted gap: `test-backend` and `type-check` are currently non-blocking
(`ci.yml:13,28`, Risk **R7**) — a signal, not a merge gate, on the exact pipeline that ships
directly to the Databricks-hosted data-write path.

---

## 3. What's deliberately *not* on a Databricks-native equivalent

- **Rate limiting** (`hono-rate-limiter`, in-memory) — not moved to Lakebase yet because
  instance count is 1 today; the gap is real but dormant (Risk **R2**, `SCALING_AUDIT.md` #3).
- **Multi-statement transactions** — the Statements REST API has no interactive transaction
  context; `SCALING_AUDIT.md` #2 identifies `BEGIN ATOMIC … END` compound statements as a
  DML-only fix that fits without switching off the REST API, gated behind CI actually blocking
  on backend tests first (#8).
- **Observability** — MLflow tracing exists in `rr-agent` but is disabled in production
  (`DISABLE_TRACING=1`) after a prior incident where synchronous trace export stalled chat
  responses; nothing has replaced it (§9.7, §11.4). Flagged in both source docs as the least
  mature dimension of the system and the actual prerequisite for validating several of the
  reasoning claims above with real numbers instead of estimates.
