# Learnings: Databricks and agentic AI, through building the RR Portal

An internship learning document. Everything here was learned by building and operating the RR Portal, so each idea is tied to a concrete decision, a bug, or a limit in this codebase. Generic theory (agent taxonomies, ReAct, orchestration patterns, frameworks) is kept separately in [AGENTIC_AI_NOTES.md](AGENTIC_AI_NOTES.md) and is referenced where it applies.

Contents

1. What I set out to learn and what I ended up building
2. Databricks: architecture and the services I used
3. Agentic AI: concepts and how they showed up in `rr-agent`
4. Engineering lessons that were not about Databricks or AI
5. Mistakes, dead ends and traps
6. What I would learn next
7. Glossary

---

## 1. What I set out to learn and what I ended up building

The goal was to understand Databricks as a platform and agentic AI as a technique by delivering one real application: a portal that takes a data-pipeline release request from draft to deployment, with an AI assistant helping with the paperwork and dashboards measuring the process.

The first version was a UI prototype. It ended as a system with a managed Postgres database, a separate AI service, a governed analytics layer and CI/CD, all inside one Databricks workspace. Almost every service in the stack was learned because the application hit a wall that the previous choice could not get past, so the order of the sections below follows the order of that pressure: hosting, then data, then AI, then analytics, then security.

---

## 2. Databricks: architecture and the services I used

### 2.1 The mental model

Databricks is a **lakehouse platform**: open table formats on cheap cloud object storage (Delta Lake), with warehouse-style governance and SQL on top, and AI services next to the data. The pieces I used, and where each sits:

| Layer | What it is | Used in the RR Portal for |
|---|---|---|
| **Workspace** | The web UI, APIs and identity boundary for a team | Everything below lives in one workspace |
| **Compute** | Serverless SQL Warehouses, clusters, app containers | A serverless SQL Warehouse for analytics; app containers for the portal |
| **Storage** | Cloud object storage (here S3) holding Delta tables | The analytics catalog's files |
| **Unity Catalog (UC)** | One governance layer: catalogs, schemas, tables, permissions, lineage | The `rr_analytics` catalog |
| **Lakebase** | A managed Postgres integrated with the workspace | The portal's operational database |
| **Databricks Apps** | A managed runtime for web apps and APIs | Hosting `rr-portal` and `rr-agent` |
| **Model Serving** | Hosted LLM and ML endpoints | Llama 3.3 70B for the assistant |
| **AI/BI Dashboards** | Dashboards defined over SQL datasets | Manager and admin analytics |
| **Asset Bundles** | Infrastructure as code for workspace resources | Deploying both apps from `databricks.yml` |
| **Secrets** | Scoped key/value store | JWT key, database password |

Two ideas that were not obvious at the start:

- **Unity Catalog is a three-level namespace**: `catalog.schema.table`. Permissions, tags, lineage and storage location are attached at those levels. Designing the catalog and schema layout up front (here `rr_analytics.bronze`, `.silver`, `.gold`) mattered more than any single table.
- **Control plane versus compute plane.** The workspace UI and APIs are Databricks-managed; data and (for classic compute) clusters run in your cloud account. With serverless, Databricks runs the compute but your storage stays yours. That distinction explained why storage credentials and IAM roles appear the moment you want external storage.

### 2.2 Databricks Apps

A Databricks App is a container Databricks runs for you, with a URL, a start command (`app.yml` / `app.yaml`), environment variables, and attached resources (secrets, warehouses, endpoints).

What I learned by deploying two of them:

- **A front door sits in front of the app.** Requests pass through a Databricks proxy that signs users in with workspace identity. The proxy also **strips the `Authorization` header**, so the portal sends its own JWT in a custom header (`X-RR-Token`). This one fact explained a long debugging session where valid tokens "disappeared".
- **Every app gets its own service principal.** Databricks injects `DATABRICKS_CLIENT_ID` and `DATABRICKS_CLIENT_SECRET`, and the app uses them to call other Databricks services. Granting that principal access (for example *Can Query* on a serving endpoint or *Can Use* on a warehouse) is a separate, manual step, and forgetting it fails with 401/403 only after deploy.
- **App-to-app calls need permission too.** The portal's service principal needed *Can Use* on the agent app before the portal could proxy to it. The browser never calls the agent directly, because the browser cannot complete the proxy's login flow.
- **Free Edition stops idle apps.** A stopped app needs `databricks bundle run <app>`; this looks like an outage but is not one.
- **Deploy only what runs.** `databricks.yml` syncs the compiled bundle and the agent source and excludes TypeScript sources, lockfiles and tests. Syncing `package.json` without a lockfile made the platform's automatic `npm install` crash, so the server ships as one self-contained esbuild bundle.

### 2.3 Lakebase (managed Postgres)

Lakebase replaced the first persistence layer, which called a SQL Warehouse over the REST Statements API for every query. That worked, but:

- every call was an HTTP request with polling, so latency was high;
- there was **no interactive transaction**, so multi-step writes could half-succeed;
- a warehouse cold start could take minutes, which blocked the whole API.

Postgres fixed all three. What I learned about Lakebase itself:

- **Hierarchy:** project, then branch (like a Git branch of the database), then endpoint (the compute you connect to). The `production` branch can be marked **protected**.
- **Scale to zero.** The endpoint suspends when idle and wakes on connection; the first query after a quiet period is slow.
- **The "endpoint disabled" trap.** Twice the API and the agent failed with SQLSTATE 28000, "The endpoint has been disabled", even though the branch was `READY` and protected. The console badge said "SUSPENDED", which also describes normal scale-to-zero, and the SQL browser could still list schemas. The only reliable check is the API: `databricks postgres get-endpoint ...` and read `status.disabled`; re-enable with update mask `spec.disabled` (not `disabled`). Lesson: when a managed service misbehaves, trust the API's state, not the dashboard's summary.
- **Roles and credentials.** The app connects as a normal Postgres role. Short-lived OAuth-style credentials can be minted with the CLI, which is better than a long-lived password but needs a refresh path.
- **Change Data Feed (CDF).** Lakebase can stream every insert, update and delete into Unity Catalog. It requires `REPLICA IDENTITY FULL` on each source table, and it requires the destination catalog to use **external storage**, not Databricks-managed default storage (see 2.5). It flushes about every 15 seconds and copies every table, including ones holding password hashes and file bytes, so what is exposed downstream has to be controlled in Silver and Gold.
- **Schema changes re-snapshot.** Adding, dropping or retyping a column on a source table makes the feed re-copy that whole table.

### 2.4 Row-level security in Postgres (a Lakebase feature I got from Postgres)

The first API version filtered rows in application code, and a review found routes that forgot to. Postgres **row-level security (RLS)** moves the rule into the database: each request runs in one transaction that sets the caller's id and role as session variables (`set_config('app.current_user_id', ...)`), and policies on `rrs` and every child table decide what `SELECT` returns. A route that forgets to filter now returns nothing instead of leaking.

Details worth remembering:

- A request-scoped `AsyncLocalStorage` carries the connection, so no function needs a client argument.
- The connection is checked out lazily, so a request that fails authentication never touches the database.
- Folding `BEGIN` and both `set_config` calls into one round trip cut about 40% of the fixed per-request cost; so did a keep-alive pool with a five-minute idle timeout, because a fresh TLS and auth handshake to a remote database cost over a second.
- Writes are still authorised in application code. RLS here is a backstop for reads, which is a deliberate scope limit, not an oversight.

### 2.5 Unity Catalog, storage credentials and external locations

Getting CDF to work taught the governance model end to end. The chain for external storage is:

`S3 bucket` → `IAM policy` (read/write on that bucket) → `IAM role` (trusts Unity Catalog's role, with the workspace's external ID, and itself) → **storage credential** (wraps the role) → **external location** (credential + path, validated by a write test) → **catalog** whose storage root is that location.

Lessons:

- Managed storage is the default, but the change feed will not write into a catalog on it, so the catalog had to live on a bucket I owned.
- The self-assume requirement in the IAM trust policy is easy to miss and the error does not say so.
- Cloud accounts have their own traps: my first AWS sign-up fixed the region to Sydney and could not be changed, so I created a second account. Budget alerts are worth setting before anything else.
- **Governance features I designed but could not finish on Free Edition:** governed tags, attribute-based access control (ABAC) policies, data classification and column masks. They are described in [UNITY_CATALOG_ENFORCEMENT.md](UNITY_CATALOG_ENFORCEMENT.md). The portal's eight roles are application roles, not Databricks identities, so Unity Catalog cannot enforce them; the portal server does.

### 2.6 SQL Warehouses and the Statement Execution API

A SQL Warehouse is compute that runs SQL over Unity Catalog tables. Serverless warehouses start in seconds and are billed per use. The Statement Execution API runs SQL over plain HTTPS (submit, then poll for `RUNNING`/`PENDING`). It is stateless, which made it a good fit for serverless hosting and a poor fit for transactions. I still use it, now only for analytics reads and the agent's table search, which is the right job for it.

### 2.7 The medallion architecture

The analytics layer follows Bronze, Silver, Gold:

| Layer | Content | How it is built |
|---|---|---|
| **Bronze** | Raw change history: every version of every row, with `_pg_change_type`, `_pg_lsn`, `_timestamp` | Written by the Lakebase feed; 65 `lb_<table>_history` tables |
| **Silver** | Current state of each entity, cleaned | SQL **views**: `row_number()` over the primary key ordered by `_pg_lsn desc`, keep rank 1, drop deletes; UUIDs converted from binary to text; sensitive columns dropped |
| **Gold** | Business-ready facts and dimensions (`fact_rr`, `fact_stage_status`, ...) | SQL views over Silver |

Things I learned:

- An update arrives as two rows, a pre-image and a post-image. Ordering by log sequence number, with a tiebreak on change type, is what makes "latest row" correct.
- Views are enough at this size and need no scheduler. At scale they would become materialised tables or a Lakeflow pipeline.
- Demo data lived in a parallel `bronze_seed` schema with an `is_seed` flag, merged in Silver, so dashboards could be demonstrated with realistic volumes without polluting real data. A single flag then controls whether dashboards show demo or real RRs.
- Sensitive tables are kept out by construction: nothing grants access on Bronze, and Silver and Gold never read the users or attachment-blob tables.

### 2.8 AI/BI Dashboards

A dashboard is a JSON definition (datasets as SQL, pages, widgets, filters) executed on a warehouse. I generated it from Python (`analytics/build_dashboard.py`) instead of clicking, which made it reviewable, repeatable and diffable, and let one generator produce both the admin and the manager dashboard. Pushing is `lakeview update`, then `lakeview publish --embed-credentials`.

Editor limits found the hard way:

- Widget expressions must be plain aggregates over real columns (`SUM`, `AVG`, `COUNT`). `COUNT_IF`, `SUM(CASE ...)`, `MEDIAN` and percentiles render as "Select fields to visualize" or a flat line. Do conditional logic as a 1/0 column in the dataset SQL.
- Division inside a widget expression can be silently dropped (a "days waiting" tile showed hours). Compute it in the dataset.
- Table widgets fall back to defaults unless the spec is complete.
- A published dashboard shows every page it has, and a link cannot hide pages, so each role that needs a different set of pages needs its own dashboard. The server decides which one a caller is given.
- Embedding in an iframe requires the portal's domain to be in the workspace's approved-domains list; users who are not Databricks users may hit a sign-in. Embedding was verified on localhost only.
- A stale editor tab shows an old copy. Close it and hard refresh before concluding a push failed.

### 2.9 Model Serving and calling an LLM from an app

I used a pay-per-token foundation model endpoint (Llama 3.3 70B) through `ChatDatabricks`. Takeaways: the endpoint name is configuration, not code (`DATABRICKS_MODEL`); pay-per-token is right at this volume; and calls from a deployed app are authenticated as its service principal.

### 2.10 Authentication: tokens, PATs and OAuth machine-to-machine

- A **personal access token (PAT)** is a long-lived static credential tied to a person. It was the first thing the project used and the main security finding of a later audit.
- **OAuth M2M** (service principal with client id and secret, exchanging them for a short-lived access token) is the replacement. `rr-agent/databricks_auth.py` and `server/lib/databricksAuth.ts` mint and cache these tokens.
- **Unified auth prefers a PAT if one is present.** Leaving `DATABRICKS_TOKEN` in the app environment silently keeps every call on the static token even when OAuth credentials exist, so the production config had to remove it entirely. Local development keeps a PAT as a fallback because the injected service principal only exists in a deployed app.
- **The portal has its own login** (JWT per demo role). True per-user identity forwarding to Model Serving or Unity Catalog needs the user to sign in through Databricks SSO, which the Free Edition workspace does not offer. That is a platform limit, not missing code, and it is written up in [AI_PLATFORM_MIGRATION.md](AI_PLATFORM_MIGRATION.md).

### 2.11 Asset Bundles and CI/CD

`databricks.yml` declares both apps, their secrets and the sync rules, so `databricks bundle deploy` followed by `databricks bundle run <app>` reproduces the deployment from any machine. GitHub Actions does exactly that on every push to `main`, after type-check, tests and build. Lessons: deploy from the same pipeline you test in; keep a path for deploying from a laptop when CI is unavailable; and remember that code on a feature branch is not deployed until it is merged to the branch CI watches.

### 2.12 Free Edition: what it allows and what it blocks

Useful for learning, with limits that shaped the design: no SSO or SCIM (so no per-user identity forwarding), non-commercial use only, apps and database compute that stop when idle, and no managed storage for CDF. Where a limit blocked a feature, I wrote the design down and marked it "not schedulable" instead of half-building it.

### 2.13 Designed but not built

AI Gateway (rate limits, guardrails, usage tracking on the endpoint), Vector Search for semantic search over approved RR summaries (the write side exists: summaries are queued after the creator signs off; the index and sync job do not), Genie for natural-language questions over Gold, Lakeflow Jobs for orchestration, and ABAC policies. Each is described in the migration docs with what it would take.

---

## 3. Agentic AI: concepts and how they showed up in `rr-agent`

The background concepts (what an agent is, ReAct, tool calling, memory, RAG, context engineering, orchestration patterns, multi-agent structures, MCP/A2A) are in [AGENTIC_AI_NOTES.md](AGENTIC_AI_NOTES.md). This section is how those ideas turned into running code.

### 3.1 Agent versus workflow

The assistant is mostly a **workflow with agentic steps**, not a free-roaming agent. The shape of the task is known (draft five sections, let the human accept each, then run three reviews), so the control flow is fixed in a graph and the model is used where judgment or language is needed: drafting text, answering questions, finding problems in a document. A free agent that decides its own steps would have been harder to test and harder to trust with a business process. Choosing the least autonomous design that solves the problem was the most important agentic lesson.

### 3.2 LangGraph in practice

LangGraph models an agent as a **state machine**: typed shared state, nodes that return updates to it, and edges (some conditional) that decide what runs next. The RR graph (`rr-agent/graph.py`):

```
ground → draft_all → review_loop ─┬─(sections pending)──► review_loop / compact
                                  └─(all accepted)──────► approvals_start ─┬─► privacy_stage ─┐
                                                                           ├─► rr_team_stage ─┼─► END
                                                                           └─► tops_stage ────┘
```

- **State** (`RRState`) holds the brief, the draft cards, which sections are accepted, the message history and the stage results. A custom reducer merges stage updates so parallel branches do not overwrite each other.
- **Conditional edges** (`_route`) choose between "review the next section", "compact the history" and "start approvals".
- **Fan-out** from `approvals_start` runs Privacy, RR Team and TOPs reviews in parallel and joins at the end.
- **`interrupt()` is human-in-the-loop.** `review_loop` pauses the graph for a person to accept or revise a section. The graph is not "waiting" in memory; it is stopped, saved and later resumed with the person's answer.

### 3.3 Memory and durable state: checkpointers

Short-term memory in LangGraph is the **checkpoint**: a snapshot of state after each step, keyed by a thread id. With the in-memory checkpointer, a restart loses every conversation. With `AsyncPostgresSaver` pointing at Lakebase, a draft survives a restart. I proved it properly: draft a real RR through the real model, hit a real interrupt, confirm checkpoint rows exist in Postgres, **kill the process**, start a fresh one with no memory, call resume, and watch it recall the exact prior draft. A test that only checks "it boots" would have passed while the feature was broken.

Things that only surfaced by running it for real:

- **Version conflict.** The latest `langgraph-checkpoint-postgres` requires a newer `langgraph-checkpoint` than the pinned `langgraph` allows, so the checkpointer is pinned to the 2.x line (the pin and the reason are in `requirements.txt`).
- **Pool settings matter.** The saver needs `autocommit=True` (one setup migration uses `CREATE INDEX CONCURRENTLY`, illegal inside a transaction), `row_factory=dict_row` and `prepare_threshold=0`.
- **Database grants.** The role needed `CREATE` and `USAGE` on a schema to create its checkpoint tables.
- **Windows event loop.** psycopg needs a selector event loop; `uvicorn app:app` forces a Proactor loop on Windows regardless of policy, so the agent is started with `python app.py`, which passes the right loop to `uvicorn.run`.
- **Not everything is durable.** Thread ownership and rate-limit buckets are still in process memory. Durable agent state and in-memory bookkeeping are different things; check which one each piece of state is.

### 3.4 Context engineering

The model only knows what the prompt contains, so the prompt is an engineered artifact:

- **Ground before drafting.** The `ground` node searches Unity Catalog for related tables and checks Lakebase for duplicate RRs, then puts the results in the prompt. Grounding is best-effort with a timeout: if it fails, drafting continues without it, because the helper must not be able to take down the feature it is helping.
- **Tell the model the rules it cannot guess.** The prompt lists the allowed values for enum fields, today's date (so it does not propose past dates), and which fields take hours.
- **Compaction.** When the message history passes a threshold, a `compact` node summarises it so the context stays small. The UI shows a context-budget rail so users can see this happening.
- **Scope the context by page.** Chat answers are grounded in the RR's saved values, and a helper corrects which page a field belongs to, because the model sometimes attributes a field to the wrong page.

### 3.5 Guardrails: never trust model output

The model's output is untrusted input. Two layers handle that:

1. **Human accept gate.** The agent never writes to the database. It returns proposed fields as cards; only the user pressing Apply (or Apply all) saves them. The gate is real, not advisory, because the agent has no write path.
2. **Deterministic validation before Apply** (`src/lib/agentToRR.ts`): refuse IDs not present in the brief, ARB numbers not in the registry, ETAs in the past, enum values that do not match after normalisation. Validation findings from the model are also cleaned (`_clean_findings`) and cross-checked against deterministic required-field gaps (`_required_gaps`), so the model cannot invent a blocker or hide a real one.

Rule of thumb that came out of this: let the model propose, let code dispose.

### 3.6 Streaming and UX

Draft generation streams to the browser over **Server-Sent Events** (`/agents/stream`), proxied through the portal so the browser only ever talks to one origin. Long LLM calls feel acceptable when text appears progressively, and the portal's proxy gives the agent 60 seconds to start responding, a known weak point for slow drafts.

### 3.7 Testing something non-deterministic

- A **mock LLM** (`_MockLLM`, selected when `DATABRICKS_MODEL=mock` or no host is set) returns canned answers, so graph wiring, contracts and guardrails are tested offline and in CI in seconds.
- Contract tests pin the request/response shapes between the portal and the agent.
- Deterministic helpers (field validation, patch mapping, page correction) are unit-tested, which is where most of the real logic lives.
- The real-model path was verified by hand with an end-to-end walkthrough, and the document says plainly that it is not covered by CI.

### 3.8 Observability

MLflow tracing exists but is disabled in production (`DISABLE_TRACING=1`) after synchronous trace export stalled chat responses. Nothing replaced it, so there are no latency or quality numbers for the AI features beyond manual checks. This is the least mature part of the system and the first thing to fix before claiming the assistant is "good".

### 3.9 Where an agent should not decide

Drafting and validation are suggestions a person can reject. Approving a release is not. The assistant helps reviewers by finding problems and summarising, but the approve, reject and flag actions are always a human action recorded against a named person. That boundary is a design decision, and it is what made the system acceptable for a governed process.

---

## 4. Engineering lessons that were not about Databricks or AI

- **Documentation drifts faster than code.** Several documents confidently described a second hosting target and a persistence layer that no longer existed. A review pass that labelled every claim as verified or not (kept in `archive/FINAL_REVIEW.md`) found false claims in the team's own docs. Write what you verified, say how, and date it.
- **"It compiles" is not "it works".** The worst bugs (agent state loss on restart, the Windows loop, the PAT overriding OAuth) only appeared when the real thing was run end to end.
- **Put the invariant where it cannot be forgotten.** RLS for reads, a database constraint for roles, a deterministic validator for AI output: each replaced "every developer remembers to check".
- **Time zones and dates.** Postgres `DATE` columns were returned by the driver as JavaScript `Date` objects, shifting calendar days in any timezone ahead of UTC and breaking `<input type="date">`. Returning the raw `YYYY-MM-DD` string fixed it.
- **Idempotent migrations and seeding.** Boot-time `CREATE ... IF NOT EXISTS`, "seed if empty" and "ensure admin exists" made restarts safe.
- **Rate limits and timing.** Login hashes a dummy password for unknown users so response time does not reveal which usernames exist.
- **Keep PII out of the database.** Sample tables inside RR documents are masked before the write, and the author is told what changed.
- **Shared components hide dead behaviour.** A shared footer button that looks like "Submit" did nothing in one mode. Before trusting a button's label, check what it calls.
- **Windows and shells.** `npm` scripts run under `cmd` on Windows; a script that used `test -d` or POSIX quoting failed there, and moving the esbuild call into a small Node script fixed it for every platform. PowerShell 5.1 strips inner double quotes passed to native executables.
- **Working with an AI coding assistant.** It was fastest when I gave it a verifiable goal and slowest when the goal was vague. It also produced confident, wrong documentation, which is why verification habits mattered more, not less.

---

## 5. Mistakes, dead ends and traps

| What happened | What it taught |
|---|---|
| Built persistence on the SQL Statements API | Choose the store for the access pattern (transactional app data), not for the first thing that works |
| Left a PAT in the app environment | Credentials have precedence rules; a "fallback" can silently become the primary |
| Trusted the console's "SUSPENDED" badge | Query the API for the real state |
| Pinned nothing, then hit a dependency conflict in the checkpointer | Pin with a comment saying why |
| Edited the dashboard in the UI, then pushed from the generator | A generated artifact has one source of truth; edit the generator |
| Used `COUNT_IF` and `MEDIAN` in widgets | Learn the target tool's real expression limits early |
| Planned SSO and identity forwarding | Check platform limits before designing around a feature |
| Merged and deployed from a laptop before review | Fast, but the live app and `main` diverged; keep them in step |
| Large documents written before the code settled | Prefer short documents that link to code |

---

## 6. What I would learn next

- Provision a **Vector Search** index on approved RR summaries and add a search agent, finishing the write side that already exists.
- Put the endpoint behind **AI Gateway** for rate limits, guardrails and usage tracking, and bring back tracing with asynchronous export.
- Replace the Silver and Gold views with a **Lakeflow** pipeline and expectations (data quality checks).
- Learn **Genie** for natural-language questions over Gold.
- On a paid workspace, move to **Databricks SSO** with on-behalf-of user tokens and Unity Catalog **ABAC** policies.
- Evaluate the assistant properly: a small labelled set of RR drafts, an LLM-as-judge or rubric, and tracked scores per release.

---

## 7. Glossary

| Term | Meaning |
|---|---|
| **Lakehouse** | Open-format data on cloud storage with warehouse-style governance and SQL |
| **Delta Lake** | Table format with transactions and time travel over Parquet files |
| **Unity Catalog** | Databricks' governance layer: catalog.schema.table, permissions, lineage |
| **Lakebase** | Managed Postgres inside Databricks |
| **CDF** | Change Data Feed: stream of row changes from a source table |
| **Medallion** | Bronze (raw), Silver (clean), Gold (business-ready) layering |
| **Databricks App** | Managed container running a web app or API |
| **Service principal** | A non-human identity for an app or job |
| **OAuth M2M** | Machine-to-machine token exchange with a client id and secret |
| **PAT** | Personal access token, a long-lived static credential |
| **Asset Bundle** | Declarative definition of workspace resources, deployed with the CLI |
| **Model Serving** | Hosted model endpoints (here a foundation model) |
| **RLS** | Row-level security, database-enforced row filtering |
| **LangGraph** | Library for building agents as state machines |
| **Checkpointer** | Stores graph state after each step so a run can pause, resume or survive restarts |
| **interrupt()** | LangGraph primitive that pauses a graph for human input |
| **Grounding** | Supplying real data to the prompt so the model does not guess |
| **Context compaction** | Summarising history to keep the prompt small |
| **SSE** | Server-Sent Events: one-way streaming from server to browser |
