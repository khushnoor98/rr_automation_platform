# RR Portal — Findings & Proposed Databricks-Native Architecture

**Purpose of this document:** a single, self-contained summary of (1) the issues currently present in the RR Portal application, and (2) a concrete, Databricks-native architecture that resolves them — for presentation to management.

---

## 1. Current State — Issues in the App Today

23 issues, grouped by severity. Each entry states *why* it's a problem and *what it actually puts at risk* — security, scaling/overhead, reliability, cost, or compliance.

### 1.1 Critical — exploitable today by any logged-in user, regardless of role

**C-1 · Any user can edit or permanently delete any other user's release request**
- There is no check anywhere in the delete/edit code confirming the requester owns, or is authorized to act on, the record being changed.
- Verified live: a lowest-privilege "developer" account deleted a release request that belonged to a different user — one API call, no warning, no confirmation step.
- Deletion also destroys that RR's entire approval history in the same action, with no undo and no recovery mechanism.
- **Impact — Security:** broken access control (IDOR). **Impact — Compliance:** the approval trail that is supposed to prove who signed off on a release can simply be erased by anyone.

**C-2 · Approval-chat messages can be forged**
- When a message is posted into an RR's approval conversation, the system records *who it's from* based on a value the sender's own browser sends — not on their actual logged-in identity.
- A developer can post a message and have it display as if the RR Team, Privacy, or TOPs team said it.
- Anyone can also delete any message in any approval thread, not just their own.
- **Impact — Security/Compliance:** the approval conversation — the record of who actually approved what — cannot be trusted as evidence.

**C-3 · An unauthenticated page leaks internal infrastructure details**
- A hidden diagnostic web address, left in from development, requires no login at all.
- It returns the exact address of the company's database server, the internal warehouse ID, and part of a live access token — to anyone who requests it.
- Every request to this page also triggers a real, billable database query.
- **Impact — Security:** infrastructure disclosure, useful to an attacker for targeting. **Impact — Cost:** an unauthenticated party can trigger billed database activity indefinitely, with no rate limit.

**C-4 · A second approval system has the identical missing-ownership bug**
- The "My Approvals" feature — used to approve access requests to sensitive databases and to sign off on architecture review meetings — has no check that the person clicking "approve" is the person the request was actually routed to.
- Verified live (safely, using requests that don't exist, so no real data was changed): the system accepted and confirmed the approval anyway, proving no ownership or even existence check runs.
- **Impact — Security:** a user could approve their own request for access to data they aren't authorized for, or self-approve a review meeting that's supposed to require independent sign-off.

**C-5 · A full admin login is visible to anyone who opens the app**
- The username and password for the highest-privilege "Super Admin" role — along with every other role's credentials — are shipped directly in the code the browser downloads, and shown as one-click login buttons on the public sign-in screen.
- Because admin bypasses every permission check in the system, this makes every role-based restriction in the app effectively optional for anyone who notices the button.
- **Impact — Security:** total privilege escalation available to anyone who loads the login page, no credentials guessing required.

### 1.2 High — real operational and security risk, not yet catastrophic

**H-0 · The live app may not match the reviewed code**
- The build process that packages the app for deployment does not stop or report an error when it actually fails — it silently falls back to shipping whatever was built previously.
- Verified: the currently deployed build files are measurably older than the current source code, meaning recent changes were not actually reaching the deployed version.
- **Impact — Reliability/Process:** nobody can be confident the live app is running the code that's been reviewed and approved.

**H-1 · The server starts up "healthy" even when login security is broken**
- If the secret key used to sign login sessions is missing or too weak, the app is supposed to refuse to start. Instead it boots normally, reports itself as healthy, and silently serves broken authentication.
- Verified live: started the server with a deliberately weak key — it came up, passed its health check, and kept serving requests.
- **Impact — Security:** a misconfiguration that should be caught immediately at deployment instead goes completely unnoticed.

**H-2 · The main task list takes up to 16 seconds to load**
- A single page load fires more than 20 separate database round-trips, because related data (team members, approval stages, deployment info) is fetched with one extra database call *per item, per row* instead of in a single efficient query.
- Measured live: 15.9 seconds for 7 release requests; 8.3 seconds for 8. This is already noticeable at a handful of records.
- **Impact — Scaling/Overhead:** the load time gets worse in direct proportion to how many release requests exist — this does not scale as the team's usage grows.

**H-3 · A background process can hang and keep billing indefinitely**
- A loop that waits on database results has no maximum wait time and no retry limit — a slow or stuck query leaves the request (and its cost) running forever instead of failing cleanly.
- **Impact — Reliability/Cost:** unbounded resource consumption on a single slow query, with no automatic recovery.

**H-4 · Creating or deleting a release request is not one safe operation**
- Creating a release request takes roughly 14 separate, unprotected database steps in sequence (insert the record, insert each team member, insert each approval stage, etc.).
- If anything fails partway through, the release request is left in a broken, half-created state — missing approval stages, missing team members — with no automatic cleanup and no rollback.
- **Impact — Reliability:** partial failures silently create corrupted, unusable records that accumulate over time.

**H-5 · The AI assistant's safety limits break the moment a second server is added**
- The controls that (a) stop abuse of the AI assistant and (b) decide which user "owns" an in-progress conversation are both stored only in that one server's temporary memory — not in a shared, durable location.
- If a second server were added for redundancy or scale, a different user's request landing on the second server would be treated as the *first* claim on someone else's private draft conversation.
- **Impact — Security & Scaling combined:** this is not just a performance limitation — a standard scaling action (adding a second server) actively converts a working security control into a vulnerability.

**H-6 · The AI assistant loses in-progress review work on restart**
- A reviewer's progress through the AI-drafted release request (which sections have been accepted, edited, etc.) is held only in the server's temporary memory, not saved anywhere durable.
- The AI service is designed to shut down automatically when idle to save cost — which means a reviewer who steps away mid-review returns to find their progress erased.
- **Impact — Reliability & User Trust:** this directly undermines the core promise of the AI assistant feature.

**H-7 · Release request ID numbers can collide**
- New release request IDs are picked randomly from a pool of only 900 possible values per year, with no check to prevent two different requests from getting the same ID.
- Once two records share an ID, editing or deleting one silently corrupts or destroys the other.
- The current dataset already has enough records that this is a near-term, not theoretical, risk.
- **Impact — Reliability/Data Integrity:** silent, hard-to-diagnose data corruption.

**H-8 · Deleting a release request leaves orphaned data behind**
- The cleanup logic that runs when a release request is deleted misses several related tables — data tied to that request (source-access approvals, outbound approval requests) is left behind with no owning record and no automated way to detect or clean it up.
- **Impact — Data Integrity/Cost:** slow, invisible accumulation of orphaned data over time.

### 1.3 Medium — real, but lower urgency or narrower blast radius

| # | Issue | Why it matters | Impact |
|---|---|---|---|
| M-1 | The AI assistant can hold a server connection open for up to 60 seconds per request, and discards all progress with no way to resume if the model doesn't respond in time. | Ties up server capacity per request; wasted work on timeout. | Scaling / Overhead |
| M-2 | A setting meant only for automated testing, if ever left on by accident in a real deployment, silently raises the allowed login attempts from 10 to 10,000 — disabling brute-force protection. | One misconfigured environment variable removes a security control with no warning. | Security |
| M-3 | A more secure login-signing method exists in the code, but provides no real benefit yet because the system silently falls back to the older, weaker method whenever the newer one fails. | The upgrade doesn't actually raise the security floor until the old method is fully retired. | Security |
| M-4 | True/false values aren't reliably preserved when saved to the database — they're stored as the literal text "true"/"false" rather than a real boolean, requiring manual workarounds throughout the code. | Fragile, easy to introduce subtle bugs when extending the app. | Reliability |
| M-5 | The app continuously re-checks the database in the background (every 2, 5, and 10 seconds on different pages) regardless of whether anything has actually changed. | Constant background load even when nobody is actively using the page. | Scaling / Overhead |
| M-6 | The app is hosted in two different places simultaneously, with no single designated "main" version and no shared deployment pipeline between them. | The two copies can silently drift out of sync with each other. | Reliability / Process |
| M-7 | Automated code-quality and security checks are configured to *not* block a bad deployment — they run, but a failure doesn't stop the release. | Broken or insecure code can reach production without anyone being alerted. | Reliability / Security |
| M-8 | Several navigation elements in the app cannot be operated with a keyboard alone. | Accessibility gap; blocks keyboard-only and assistive-technology users. | Accessibility |
| M-9 | The AI assistant's entire conversation history is stored only in the user's own browser, never on any server. | A colleague can never see or continue someone else's AI-drafted session; the full conversation is re-sent on every single message (growing steadily slower and more expensive as it gets longer); and nothing stops a modified client from injecting fake prior messages to manipulate what the AI "remembers." | Scaling / Overhead + Security |

---

## 2. Databricks-Native Target Architecture — Issue-by-Issue Resolution

The remainder of this document proposes a target architecture built entirely on Databricks-native components, and maps it directly back to the issues above — component by component, issue by issue.

### 2.1 The design pattern, and the one thing added to it

The target follows the standard modern data-platform pattern: an ingest/operational layer feeds a bronze → silver → gold medallion, transformed by a declarative pipeline layer; a serving layer and an AI layer both read from gold; consumption fans out to BI dashboards, natural-language querying, and AI interfaces; Unity Catalog runs as a governance layer touched by everything; and an orchestration layer schedules the pipeline work.

The one addition this app specifically needs, that a purely analytical platform wouldn't: **a live, low-latency operational database sitting in front of the medallion.** Users fill in forms and expect sub-second saves — that's not what an analytics-oriented gold layer is built for. **Lakebase** (Databricks' managed Postgres database) is that operational layer.

```mermaid
flowchart TB
  subgraph TOP["Orchestrate — Lakeflow Jobs"]
    direction LR
    ORCH["Triggered on Lakebase change event · scheduled evaluation runs · index refresh"]
  end

  subgraph CLIENT["Client"]
    SPA["React SPA"]
  end

  subgraph APPS["Serve — Databricks Apps (identity-forwarding auth)"]
    API["rr-portal · API layer"]
  end

  subgraph OLTP["Operational tier — Lakebase (managed Postgres)"]
    LB[("release requests · approval stages · team members<br/>chat · notifications · agent turn queue · agent checkpoints")]
  end

  subgraph MEDALLION["Declarative data pipelines"]
    direction LR
    BRONZE["Bronze<br/>raw change data from Lakebase"] --> SILVER["Silver<br/>cleaned, deduplicated, typed"] --> GOLD["Gold<br/>release-request history (governed view)"]
  end

  subgraph UC["Unity Catalog — governance layer"]
    direction TB
    ABAC["Access policies + tags<br/>(role → data scope)"]
    FUNCS["Governed functions<br/>(agent tools)"]
    SYS["System tables<br/>audit · billing · lineage"]
  end

  subgraph AI["AI platform"]
    direction LR
    GW["AI Gateway"]
    AGENT["Drafting agent<br/>(same review logic as today)"]
    MS["Model Serving"]
    VS[("Vector Search index")]
  end

  MLF["Tracing & evaluation"]

  CONSUME_BI["Dashboards /<br/>SQL analytics"]
  CONSUME_GENIE["Natural-language<br/>ops querying"]

  SPA -->|"identity token"| API
  API -->|"pooled, transactional"| LB
  LB -->|"change data, off write path"| BRONZE
  GOLD -.->|"sync"| VS
  GOLD --> CONSUME_BI
  GOLD --> CONSUME_GENIE

  API -->|"enqueue turn"| LB
  AGENT -->|"claim from queue"| LB
  AGENT --> GW --> MS
  AGENT -->|"retrieve, filtered by identity"| VS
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

**What each component is, in plain terms:**

- **Client** — the existing React application. No frontend rewrite required.
- **Serve (Databricks Apps)** — hosts the API. Forwards each user's real, verified identity on every request, rather than the app acting under one shared service account.
- **Operational tier (Lakebase)** — a real transactional database, replacing the current setup where every save is a slow, unprotected call to an analytics warehouse. Real transactions, real indexes, real uniqueness constraints. This is the single biggest structural change and the one component that resolves the largest number of issues above.
- **Orchestrate (Lakeflow Jobs)** — the scheduler. Triggers the data pipeline when Lakebase changes, and runs evaluation/index-refresh jobs on a schedule.
- **Declarative data pipelines (Bronze → Silver → Gold)** — turns raw operational data into clean, reprocessable analytical history, kept entirely separate from the live operational path so neither slows the other down.
- **Governance layer (Unity Catalog)** — one place where "who can see/change what" is defined and enforced, instead of scattered checks (or missing checks) across the application code.
- **AI platform** — the AI Gateway sits between the drafting agent and the underlying language model, adding rate limiting, automatic fallback, and content safety checks. The agent itself keeps the same review logic the app has today. The Vector Search index powers "find similar past release requests."
- **Tracing & evaluation** — every AI interaction is automatically logged and can be automatically scored for quality, which does not happen today.
- **Consumption** — dashboards and natural-language querying, both reading only from the governed gold layer, never from the live operational database directly.

**For the AI platform box specifically** — exactly what's built today, what's missing, what's buildable now vs. blocked on workspace tier — see [`AI_PLATFORM_MIGRATION.md`](./AI_PLATFORM_MIGRATION.md).

### 2.2 Technology mapping

| Layer | Current | Databricks-native replacement | Why it works |
|---|---|---|---|
| Operational store | Analytics warehouse accessed over a slow REST API | **Lakebase** (managed Postgres) | Native governance integration; automatic two-way sync — governed tables sync into Lakebase for fast reads, and Lakebase changes sync out to the analytics layer for downstream use; explicitly documented as suitable for holding an AI agent's ongoing state |
| Analytics / history | Same warehouse tables, same slow query path as live operations | **Declarative data pipelines**, bronze/silver/gold, fed by Lakebase's own change stream | Built-in support for both batch and streaming transforms, with reusable pipeline building blocks |
| Orchestration | None — writes are all synchronous; startup work runs inline on every cold start | **Lakeflow Jobs** | Full workflow orchestration with conditional logic, and both scheduled and event-based triggers |
| Agent runtime | Hand-built Python service with a manually written proxy | Custom agent, authored using Databricks' current recommended agent-building interface, running the same review logic | Same underlying agent framework the app already uses; explicitly designed to support the app's step-by-step human-review workflow, unlike a pre-built chatbot component |
| Agent tools | Raw database queries called directly over HTTP | **Governed catalog functions** | Access-controlled the same way as any other governed data object; independently testable outside the agent |
| Retrieval / grounding | Simple keyword text matching | **Vector Search** (semantic index, kept in sync automatically) | Managed embeddings, and a hybrid of keyword and semantic search for better matches — though this component does **not** enforce per-user data permissions itself, so the app must apply its own filter based on the caller's verified identity |
| AI model access | Direct call straight to the model endpoint | **AI Gateway** in front of Model Serving | Rate limiting, automatic fallback between models, content safety policies, and full request/response logging |
| Access-control boundary | A hard-coded permissions table inside the application code | **Unity Catalog access policies**, attached to tagged data | Defined once, at the catalog level, and applied automatically to every table carrying the relevant tag — present or future |
| Observability | AI tracing explicitly disabled; only basic server logs | Native tracing (on by default) + automated quality evaluation | Confirmed the required tracing library is already present as a dependency of the AI libraries already in use; async-safe trace logging is the current default |
| Audit / cost / lineage tracking | None | **Built-in system tables**: access audit log, billing/usage, data lineage, query history | Fully managed by the platform, queryable with standard SQL, a full year of retention — nothing additional to build or maintain |
| Hosting | Two separate hosting providers running simultaneously, with no designated primary | **One** hosting target | A single, serverless hosting environment supporting the app's existing technology stack directly |
| Service-to-service authentication | A long-lived static access token used as a fallback credential | **Identity-forwarding authentication** — each request carries the actual logged-in user's own access token | This is the mechanism that makes every access-control rule above actually apply to the *real* person making the request, not to a shared application account |
| Business/ops-user querying | None — any question about release-request status requires reading code or asking someone directly | **Natural-language querying** over the governed data layer | Lets non-technical roles ask plain-English operational questions (e.g. "how many release requests have been stuck in Privacy review for over 5 days") without SQL or a custom dashboard |

### 2.3 Critical and High findings → resolution

| Finding | What the problem actually is | Databricks-native resolution | Mechanism |
|---|---|---|---|
| **C-1 — Broken access control on release requests.** Any user, of any role, can edit or permanently delete a release request that belongs to someone else — including its full approval history — with no ownership check at all. | Application-code fix (a missing permission check has to be added). Where Databricks genuinely helps: today, a deletion is unrecoverable. Once the operational data lives in the new store, deletion happens inside a real transaction, and because the same data is continuously and automatically mirrored into the analytics layer, a deleted record's last known state is still recoverable there — turning an unrecoverable action into a recoverable one. | Real transactions + automatic historical mirroring |
| **C-2 — Approval messages can be forged.** The system trusts whatever "sender" value a client sends when posting an approval-chat message, instead of checking the sender's actual logged-in identity. | Application-code fix (derive the sender from the verified login, not from client input). Databricks adds a second layer of protection: once these actions go through the new operational layer, the platform's own access-audit log independently and automatically records who actually made each call — a tamper-resistant second record that exists completely outside the application's own database. | Automatic, platform-level access audit logging |
| **C-3 — Unauthenticated internal diagnostic page.** A leftover debug page requires no login and exposes internal database connection details to anyone. | Pure application fix — delete the page. No infrastructure change addresses this; it's a code cleanup item. | — |
| **C-4 — Same missing-ownership bug, on a second approval system.** The "My Approvals" write actions have no check confirming the approver is actually the person the request was routed to. | Application-code fix, same root cause as C-1. The durable long-term fix is to tag the underlying data once and apply one access policy that covers it — so even if a future code change forgets to add the check, the platform-level policy still blocks the unauthorized action. | Governed access policies applied at the data layer, not the application layer |
| **C-5 — Admin credentials shipped to every browser.** A full working admin login is included directly in the code the browser downloads. | Pure application fix — remove the credentials list from the shipped code. The deeper reason it exists at all (a demo-only way to switch roles without a real login system) goes away once the app uses the platform's real, built-in user identity instead of a client-side credential list. | Native platform identity, replacing hard-coded demo logins |
| **H-0 — The deployed app may not match the reviewed code.** The build process silently ships an old, previously-built version instead of stopping when a build genuinely fails. | Build/process fix, not an infrastructure change — the build script needs to fail loudly instead of silently. | Process fix (adjacent to the platform migration, not solved by it) |
| **H-1 — The server starts up "healthy" with broken login security.** If the login-signing key is missing or too weak, the server should refuse to start — instead it boots normally. | Code fix (make this a hard failure at startup). The platform-native answer removes the underlying risk entirely: under the new identity model, the application never generates or manages its own long-lived signing key at all — the platform issues and verifies user identity directly. | Native identity issuance, removing the weak-key risk altogether |
| **H-2 — The task list takes up to 16 seconds to load.** Loading a page of release requests triggers 20+ separate slow database calls instead of one efficient query. | **Direct infrastructure fix.** This is precisely the kind of workload a real transactional database is built for: one indexed query with proper joins replaces the current one-request-per-related-item pattern entirely. | Pooled connections, real indexes, native multi-table queries |
| **H-3 — A stuck background process can hang and keep billing forever.** No timeout or retry limit exists on a database-wait loop. | Removed structurally rather than patched. The current polling pattern only exists because the current data layer has no persistent connection to wait on; a standard database connection with a normal client-side timeout replaces the need for a polling loop altogether. | Standard database connection semantics, not a REST polling loop |
| **H-4 — Creating/deleting a release request is 14 unprotected steps.** No safety net if the sequence fails partway through. | **Direct infrastructure fix.** One all-or-nothing transaction replaces the entire multi-step sequence — either the whole thing succeeds, or none of it does. | Real database transactions |
| **H-5 — AI safety controls break the moment a second server is added.** Rate limiting and conversation ownership are both held only in one server's local memory. | **Direct infrastructure fix.** Move both into the shared operational database: proper row-locking ensures only one server can claim a given piece of work at a time, and a uniqueness rule makes conversation ownership a guaranteed database fact instead of a "whoever's memory got there first" race condition. | Database-enforced locking and uniqueness constraints |
| **H-6 — The AI assistant forgets in-progress reviews on restart.** Review progress lives only in temporary memory. | **Direct infrastructure fix** — and notably, the code already has the mechanism to do this built in and ready; it's simply never been connected to a live, durable store. | Durable, database-backed conversation checkpointing |
| **H-7 — Release request IDs can collide.** IDs are drawn randomly from a pool of only 900 values per year, with no duplicate check. | Application-code fix (use a guaranteed-unique ID scheme instead). As a backstop, a real database enforces a genuine uniqueness constraint — so even if the ID-generation logic still had a bug, the database itself would reject the duplicate loudly instead of silently corrupting a second record. | Enforced uniqueness constraints as a safety net |
| **H-8 — Deleting a release request leaves orphaned data behind.** Cleanup logic misses several related tables. | Application-code fix, but the underlying category of bug — having to hand-write cleanup logic for every related table — disappears once the database itself can automatically cascade the deletion to everything related. | Automatic cascading deletion, enforced by the database |
| **M-9 — The AI assistant's memory lives only in the browser.** No server-side record of any conversation exists. | **Direct infrastructure fix**, same mechanism as H-6: server-side conversation storage means a conversation reference actually means something durable, removes the growing cost of re-sending the full history every message, and gives every release request's AI-drafting session a real record that survives independent of whichever browser started it. | Durable, database-backed conversation state |

---

## 3. Final Proposed Architecture

This is the complete, end-to-end target architecture — every component named, in one diagram.

```mermaid
flowchart TB
  USERS["7 roles — developer · pdm · rr-team<br/>privacy · tops · rr-manager · admin"]

  subgraph CLIENT["Client"]
    SPA["React SPA"]
  end

  subgraph APPS["Databricks Apps — sole hosting target"]
    API["rr-portal · API layer"]
    SSE["Live update channel<br/>(push, not polling)"]
  end

  subgraph LB["Lakebase — managed Postgres, the operational tier"]
    direction LR
    OLTP[("release requests · stages · members<br/>chat · notifications")]
    QUEUE[("agent turn queue")]
    CKPT[("agent review checkpoints")]
  end

  subgraph ORCHTOP["Orchestrate — Lakeflow Jobs"]
    ORCH["Triggered on Lakebase change event<br/>+ scheduled evaluation runs + index refresh"]
  end

  subgraph MEDALLION["Declarative data pipelines"]
    direction LR
    BRONZE["Bronze<br/>raw change data"] --> SILVER["Silver<br/>cleaned, typed"] --> GOLD["Gold<br/>release-request history (governed view)"]
  end

  subgraph UC["Unity Catalog — governance layer"]
    direction TB
    ABAC["Access policies + tags<br/>owner/role → data scope"]
    FUNCS["Governed functions<br/>find similar RRs · resolve table names"]
    SYS[("System tables<br/>access audit · billing · lineage")]
  end

  subgraph AI["AI platform"]
    direction LR
    GW["AI Gateway<br/>rate limit · fallback · guardrails"]
    AGENT["Drafting agent<br/>(same review logic as today)"]
    MS["Model Serving"]
    VS[("Vector Search index")]
  end

  MLF["Tracing + automated quality evaluation"]

  subgraph CONSUME["Consumption"]
    direction LR
    BI["Dashboards /<br/>SQL analytics"]
    GENIE["Natural-language<br/>ops querying"]
    KA["Checklist FAQ assistant<br/>(optional — under consideration,<br/>not part of this phase)"]
  end

  USERS -->|"login"| SPA
  SPA -->|"identity token"| API
  SPA -->|"one live-update connection"| SSE
  API -->|"pooled, transactional write"| OLTP
  API -->|"enqueue turn, respond immediately"| QUEUE
  SSE -.->|"notify on turn complete"| OLTP

  AGENT -->|"claim next turn, exclusively"| QUEUE
  AGENT --> GW --> MS
  AGENT -->|"retrieve, filtered by caller's identity"| VS
  AGENT -->|"call"| FUNCS
  AGENT -.->|"checkpoint at every review step"| CKPT
  AGENT -.->|"trace"| MLF
  GW -.->|"log every request/response"| MLF

  OLTP -.->|"change stream, off the write path"| BRONZE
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

**How to read it:** solid arrows are the live, user-facing request path — what happens the instant someone clicks something. Dashed arrows are background work that happens asynchronously, never blocking a user. The checklist FAQ assistant is drawn in dashed and grey deliberately — it's a plausible future addition, explicitly not part of the recommended build.

**Walking through it end to end:**

- **A user logs in.** Their identity is established once, at the front door, and carried on every subsequent request as an actual verified token — not re-asserted by the browser on each call. This single change is what makes every access-control rule described below actually enforceable per request, instead of only true for the app's own shared service account.
- **Saving a release request or an approval decision** goes straight into Lakebase as one protected, all-or-nothing transaction. This replaces today's slow, multi-step, easily-interrupted save sequence — and directly resolves the 16-second load time, the 14-step unprotected creation sequence, and the missing-ownership bugs, since the write path itself is now access-controlled at the data layer.
- **Starting a conversation with the AI drafting assistant** doesn't hold a connection open waiting for a reply. The request is dropped into a queue and the app responds immediately; the agent picks up the work on its own schedule. This removes the current design's up-to-60-second blocked connections and the risk of losing all progress on a timeout.
- **The agent's own reasoning** — every step of human review and approval — is saved durably after every step, not just held in memory. A restart, an idle shutdown, or a second server being added no longer means lost work or a hijacked conversation.
- **The agent's retrieval of similar past release requests** goes through a semantic search index, filtered by the actual asking user's identity before any result comes back — because the search index itself doesn't understand per-user permissions, the filtering has to happen explicitly, on the way in.
- **Every save on the operational side quietly flows, in the background, into the analytical history layer** — cleaned, structured, and kept separate from the live path entirely, so heavy analytical queries never compete with a user trying to save a form.
- **Dashboards and natural-language questions about the data** only ever read from that separate analytical layer, never from the live operational database — so a manager asking "how many RRs are overdue" can never slow down a developer trying to submit a form.
- **Every AI interaction is automatically logged and can be automatically scored for quality** — something that does not happen at all today.
- **Every meaningful action in the whole system is automatically recorded** in a platform-managed audit log, independent of anything the application code does or doesn't remember to log itself.

---

## 4. Data Flow Diagram

This diagram traces the literal path data takes through the proposed system — from a user's action, through each processing step, into and out of storage, to what ultimately reaches another user or a dashboard. Rectangles are people/external systems, rounded shapes are processing steps (numbered in the order they typically occur), and cylinders are the places data actually comes to rest.

```mermaid
flowchart TB
  E1["Developer / PDM"]
  E2["RR-Team / Privacy /<br/>TOPs / RR-Manager"]
  E3["Admin"]
  E4["AI language model<br/>(external endpoint)"]

  P1(["1.0 Authenticate<br/>(verify identity, issue token)"])
  P2(["2.0 Manage release request<br/>(create / edit / delete)"])
  P3(["3.0 Process approval<br/>decision"])
  P4(["4.0 Queue an<br/>AI assistant turn"])
  P5(["5.0 Run the AI turn<br/>(pick up work, research, draft)"])
  P6(["6.0 Save review<br/>progress"])
  P7(["7.0 Sync to<br/>analytical history"])
  P8(["8.0 Refresh the<br/>search index"])
  P9(["9.0 Log & score<br/>the AI interaction"])
  P10(["10.0 Answer analytics<br/>questions"])

  D1[("D1 — release requests, stages,<br/>team members, chat, notifications")]
  D2[("D2 — AI assistant work queue")]
  D3[("D3 — AI assistant review checkpoints")]
  D4[("D4 — cleaned analytical history<br/>(intermediate)")]
  D5[("D5 — governed release-request<br/>history (final)")]
  D6[("D6 — semantic search index")]
  D7[("D7 — automatic audit / billing /<br/>lineage records")]
  D8[("D8 — AI traces + quality scores")]

  E1 -->|"username/password"| P1
  E2 -->|"username/password"| P1
  E3 -->|"username/password"| P1
  P1 -->|"verified identity token"| P2
  P1 -->|"verified identity token"| P3

  E1 -->|"title, fields, team members"| P2
  P2 -->|"access-checked write"| D1
  D1 -->|"current RR state"| P2
  P2 -->|"confirmation"| E1

  E2 -->|"approve / send back / flag"| P3
  P3 -->|"access-checked write"| D1
  P3 -->|"status change notice"| E1
  P3 -->|"status change notice"| E2

  E1 -->|"brief or chat message"| P4
  P4 -->|"queued work item"| D2
  P4 -->|"immediate acknowledgment"| E1

  D2 -->|"claim next item, exclusively"| P5
  P5 -->|"look up similar history"| D5
  P5 -->|"filtered search"| D6
  P5 -->|"draft request"| E4
  E4 -->|"draft response"| P5
  P5 -->|"draft fields, findings"| D1
  P5 -->|"result, live update"| E1

  P5 -->|"review step reached"| P6
  P6 -->|"checkpoint saved"| D3
  D3 -->|"resume where left off"| P5

  D1 -->|"change record"| P7
  P7 -->|"raw records"| D4
  D4 -->|"cleaned, structured"| P7
  P7 -->|"final governed rows"| D5

  D5 -->|"content to embed"| P8
  P8 -->|"updated search vectors"| D6

  P5 -->|"interaction record"| P9
  P9 -->|"trace + quality score"| D8
  D1 -.->|"recorded automatically"| D7

  D5 -->|"question, in plain English or SQL"| P10
  P10 -->|"answer"| E2
  P10 -->|"answer"| E3

  classDef entity fill:#1B3A2E,stroke:#2FA36B,color:#CDEFDE;
  classDef store fill:#3A2A12,stroke:#E2861C,color:#F6DDB0;
  class E1,E2,E3,E4 entity;
  class D1,D2,D3,D4,D5,D6,D7,D8 store;
```

**Full walkthrough, step by step:**

- **1.0 Authenticate** is the foundation everything else depends on. No later step accepts an identity claim from anywhere except this one verified source — which is what makes every access check downstream actually trustworthy, rather than relying on something a client happens to say about itself.
- **2.0 Manage release request** and **3.0 Process approval decision** are the two actions that, in the app today, have no ownership check at all. In this design, both paths write through the same access-checked route into `D1` — there's no longer a code path where an unchecked write can slip through.
- **4.0 Queue an AI assistant turn** returns to the user immediately rather than making them wait on the AI. **5.0 Run the AI turn** does the actual work — looking up similar past requests, calling the language model, and writing draft content back — on its own schedule, independent of the original request. **6.0 Save review progress** is what makes a partially-reviewed AI draft resumable even after a restart, something the current design cannot do at all.
- **7.0 Sync to analytical history** and **8.0 Refresh the search index** are the only two processes in the entire diagram that run asynchronously, off to the side, with nothing in the user-facing half of the system ever waiting on them. This is deliberate: a brand-new release request being invisible to search or dashboards for a short window after creation costs nothing, because nothing user-facing depends on that window closing quickly.
- **9.0 Log & score the AI interaction** produces the audit trail for AI-assisted drafting that does not exist in the app today.
- **10.0 Answer analytics questions** is intentionally the *only* process reading from the final governed history — dashboards and natural-language queries never touch the live operational data directly, which is what keeps analytical/reporting load completely separate from the day-to-day operational load of people actually using the app.
