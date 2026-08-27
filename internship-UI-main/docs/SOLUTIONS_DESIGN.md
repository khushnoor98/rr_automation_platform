## Table of Contents

1. [Introduction](#1-introduction)
2. [Executive Summary & Business Case](#2-executive-summary--business-case)
3. [Stakeholders & Personas](#3-stakeholders--personas)
4. [Architecture Overview](#4-architecture-overview)
5. [Technology Stack & Rationale](#5-technology-stack--rationale)
6. [Deployment Topology](#6-deployment-topology)
7. [Data Architecture](#7-data-architecture)
8. [API Contract Specification](#8-api-contract-specification)
9. [AI Subsystem Design — `rr-agent`](#9-ai-subsystem-design--rr-agent)
10. [Security Architecture](#10-security-architecture)
11. [Non-Functional Requirements](#11-non-functional-requirements)
12. [Testing Strategy](#12-testing-strategy)
13. [CI/CD Pipeline](#13-cicd-pipeline)
14. [Risk Register](#14-risk-register)
15. [Technical Debt & Open Issues](#15-technical-debt--open-issues)
16. [Appendices](#16-appendices)
17. [Goals and Non-Goals](#17-goals-and-non-goals)
18. [Requirements](#18-requirements)
19. [Alternatives Considered](#19-alternatives-considered)
20. [Dependencies](#20-dependencies)

---

## 1. Introduction

### 1.1 Purpose
This document specifies the architecture, data model, API contracts, security posture, and operational characteristics of the RR Portal

### 1.2 Scope
- The RR Portal web application (React SPA + Hono API)
- The `rr-agent` AI drafting/validation service (FastAPI + LangGraph)
- Data persistence on Databricks SQL (Delta tables)
- Both live deployment targets: Vercel and Databricks Apps

---

## 2. Executive Summary & Business Case

### 2.1 Problem Statement
Before this portal existed, a Release Request moved through a purely manual, multi-system process - Azure DevOps for the work item, DataKatalogam for use-case/ARB linkage and post-deployment entity linking, Microsoft Teams and email for cross-team handoffs, and an offline Word/Markdown document as the actual release artefact - with no single system owning the end-to-end state. This produced three concrete failure modes:

1. **Stakeholder response delays.** When a reviewer (often the original issue reporter) went quiet, the only escalation path was manual and undocumented in any system: ping for a week, escalate to their manager if still no response, escalate to senior leadership if it dragged on further. Nothing tracked how long a task had been sitting in a given stage or triggered the next escalation automatically
2. **Manual, post-hoc form validation.** There was no inline validation at entry, so incomplete or incorrect submissions were caught late and bounced back to the developer, repeating the review cycle
3. **High-effort, error-prone document authoring.** The RR document was written entirely offline, with the developer or PDM manually cross-referencing DataKatalogam (ARB/use case), Azure DevOps (work item fields), and Excel (table names) to assemble it. It was also highly repetitive, with a large scope for automation to extract information

### 2.2 Solution Summary
A role-scoped internal web application backed by a durable relational store, where:
- Every RR is one row with a versioned JSON form/document body
- The approval pipeline ordered state machine enforced **server-side**
- Every stage transition is timestamped and attributed, and per-field revision notes travel with the RR rather than living in someone's inbox
- An LLM-backed assistant (`rr-agent`) can draft the release documentation conversationally from a plain-English brief, reducing the time-to-first-draft without removing the human review gate (the agent never auto-submits; every section requires explicit human accept). Equally, it can help review and flag incorrect fields

### 2.3 Success Criteria
- Every RR has one authoritative status queryable at any time
- No approval-stage transition is possible without server-side role authorization
- Every access request to a source table carries a mandatory justification, and every denial carries a mandatory reason
- Time-to-first-draft for a new RR's core fields is minutes (AI-assisted conversational fill), not hours of manual form entry

### 2.4 Assumptions & Current Constraints
- **Roles are not scaled.** Currently , there is only one user per role for demonstration purposes
- **No offline mode.** Every read/write requires network connectivity to either Vercel's edge or the Databricks Apps runtime, and from there to the Databricks SQL Warehouse
- **No async job runner.** There is no message queue or event bus — every operation, including the AI agent's longer-running LLM calls, is a synchronous HTTP request/response bounded by an explicit proxy timeout (§4.1, §9.6). On the Vercel deployment target this is directly solvable on-platform with **Vercel Queues** (durable, at-least-once delivery, built on Fluid Compute) rather than external infrastructure — but Queues has no equivalent on the Databricks Apps target, so adopting it would make the two deployment paths diverge further (§6.1) unless a matching mechanism is added on the Databricks side too

---

## 3. Stakeholders & Personas

The system enforces exactly seven roles at the JWT/API layer. Role is embedded in the signed token (`JWTPayload.role`) and re-validated server-side on every mutating call - the current frontend's role picker is just for demonstration purposes, and should be removed later

| Role | Responsibility | Primary actions | Approval authority |
|---|---|---|---|
| `developer` | Authors technical RR content | Create/edit RRs, request Source/Impact approvals, respond to revisions, use AI assistant | None |
| `pdm` | Authors business-facing RR content | Create/edit RRs (business fields), Business/Ranger-Policy/Retention approvals | None |
| `rr-team` | Primary technical review gate | Review every RR type, request revisions, approve `rr-team` stage | `rr-team` stage |
| `privacy` | Data-privacy review gate | Review Normal/Bug-Fix RRs for PII/compliance exposure | `privacy` stage |
| `tops` | Deployment execution & final sign-off | Approve `tops` stage, record CR number/executor/deployment window | `tops` stage |
| `rr-manager` | Cross-team visibility & assignment | View all RRs, approve on the `rr-team` stage (shares authority with `rr-team`), no other stage authority | `rr-team` stage (shared) |
| `admin` | System-wide override & support | Bulk-approve, override any stage regardless of role, open any RR in reviewer mode, view system-wide dashboard | **All stages, unconditionally** |

### RACI — approval-stage transitions

| Activity | developer | pdm | rr-team | privacy | tops | rr-manager | admin |
|---|---|---|---|---|---|---|---|
| Create RR | R/A | R/A | I | I | I | I | I |
| Fill RR Form/Document | R/A | R/A | C | I | I | I | I |
| Approve `privacy` stage | I | I | I | R/A | I | I | A |
| Approve `rr-team` stage | I | I | R/A | I | I | R/A | A |
| Approve `tops` stage + record deployment | I | I | I | I | R/A | I | A |
| Bulk-override any stage | — | — | — | — | — | — | R/A |

*(R = Responsible, A = Accountable, C = Consulted, I = Informed)*

---

## 4. Architecture Overview

### 4.1 Architectural style
A **modular monolith on the backend** (single Hono app, route-per-domain, no internal service boundaries) paired with a **separately deployable AI microservice** (`rr-agent`, Python/FastAPI). The frontend is a single-page React application with no server-side rendering. There is no message queue, no event bus, and no async job runner — every operation is a synchronous HTTP request/response, including the AI agent's longer-running LLM calls (bounded by an explicit proxy timeout, 9.6)

### 4.2 System Context (C4 Level 1)

Source: `docs/diagrams/system-context.mmd`

![RR Portal system context diagram](diagrams/system-context.png)

### 4.3 Container Diagram (C4 Level 2)

Source: `docs/diagrams/container-diagram.puml`

![RR Portal container diagram](diagrams/container-diagram.png)

**Both deployment targets are live simultaneously** — `rr-agent`'s configured `ALLOWED_ORIGINS` in `rr-agent/app.yaml` lists both the Vercel domain and the Databricks Apps domain, confirming CORS is intentionally open to either front end

### 4.4 Component Diagram — Backend (C4 Level 3)

Same backend topology as architecture diagram

### 4.5 Component Diagram — Frontend (C4 Level 3)

Source: `docs/diagrams/component-frontend.puml`

![RR Portal frontend component diagram](diagrams/component-frontend.png)

### 4.6 Component Diagram (PlantUML render)

The PlantUML render below gives the backend topology
Source: `docs/diagrams/architecture.puml`.

![RR Portal architecture diagram](diagrams/architecture.png)

---

## 5. Technology Stack & Rationale

| Layer | Technology | Rationale / Notes |
|---|---|---|
| Frontend framework | React 18.3 + TypeScript, Vite 6 | Vite gives sub-second HMR for a form-heavy UI with many pages; no SSR requirement since this is an authenticated internal tool with no SEO surface |
| Styling | Tailwind CSS v4 + shadcn/ui (Radix primitives) | Utility-first CSS keeps the large number of near-identical form pages consistent without a custom design-system build; Radix gives accessible primitives (dialogs, dropdowns) for free |
| Client data layer | TanStack React Query v5 | Server-state caching, background refetch, and optimistic mutations without hand-rolled cache invalidation; used for all REST calls except the AI agent's direct fetches |
| Backend framework | Hono 4 on `@hono/node-server` | Minimal, fast, framework-agnostic enough to run identically as (a) a long-lived Node process and (b) a bundled Vercel serverless Function — the same `app.ts` powers both deployment targets, avoiding a fork |
| AuthN | `jsonwebtoken` (HS256, RS256-ready), `bcryptjs` | JWT avoids server-side session storage |
| Persistence | Databricks SQL Warehouse via the SQL **Statements REST API** | `db/client.ts` issues raw parameterized SQL over HTTPS |
| AI runtime | FastAPI + LangGraph (Python), Databricks Model Serving | LangGraph gives an explicit, inspectable state machine (with human-in-the-loop `interrupt()`) for the drafting flow |
| Hosting | Vercel (frontend CDN + Function) **and** Databricks Apps (both `rr_portal` and `rr_agent`, via Asset Bundle) | Dual-hosted |
| Testing | Vitest (frontend unit, backend integration), Playwright (E2E), pytest (`rr-agent` contract tests) | Three separate test runtimes for three separate language/runtime boundaries |

---

## 6. Deployment Topology

### 6.1 Dual Deployments
The repository ships **two independent, parallel production deployment paths** for the same application code:

1. **Vercel** — `vercel.json` rewrites all API path prefixes to a single serverless Function (`api/handler.mjs`, an esbuild bundle of `server/vercel.ts`); the frontend is served from Vercel's static CDN. `rr-agent` is *not* deployed to Vercel — Vercel's Node backend reaches it as an external Databricks App over the network
2. **Databricks Apps** — `databricks.yml` defines a Databricks Asset Bundle with two app resources, `rr_portal` (the same Node/Hono backend, run as a long-lived process via `server/dist/bundle.mjs`) and `rr_agent` (the Python FastAPI service, run via `uvicorn app:app`). CI deploys both on every push to `main`

Both targets are configured to be reachable simultaneously, based on which the user prefers

### 6.2 Deployment Sequence

Source: `docs/diagrams/deployment-sequence.mmd`.

![RR Portal CI-driven deployment sequence diagram](diagrams/deployment-sequence.png)

---

## 7. Data Architecture

### 7.1 Persistence Mechanism
All application state lives in **Delta tables** in a single Databricks SQL schema (`rr_portal`, configurable via `DATABRICKS_SCHEMA`), accessed exclusively through the **SQL Statements REST API** (`POST /api/2.0/sql/statements`, polled via `GET /api/2.0/sql/statements/:id` for long-running queries)

### 7.2 Design Decisions

| Decision | Benefit | Cost |
|---|---|---|
| `rrs.form_data` as a single JSON blob rather than normalized columns | The RR Form/Document schema differs per RR type (Normal/Minor/Bug-Fix) and evolves without a migration | No server-side filtering/querying on individual form fields; any such query would require pulling and parsing every row client-side |
| `rr_approval_stages.flags` as a JSON map (`field_key → note`) | Drives the per-field "flag" UI in reviewer mode without a separate table/join | Same query-ability limitation as above; flags are opaque to SQL |

---

### 8.3 Chat

| Endpoint | Method | Notes |
|---|---|---|
| `/rrs/:id/messages` | GET | Ordered by `created_at, id` |
| `/rrs/:id/messages` | POST | Body `{ stage_id, from_role, text, timestamp? }` |
| `/rrs/:id/messages/:msgId` | DELETE | 404 if not found for that RR |

Polled every 5s (React Query) — no WebSocket/SSE push. Fine at current message volume; a scalability ceiling if RR count grows (§23).

### 8.5 Stage-transition notification fan-out

The system's only cross-role event mechanism, triggered inside `PATCH /rrs/:id/stages/:stageId`:

| New status | Notified roles | Type |
|---|---|---|
| `reviewing` | The stage's own role | `assignment` |
| `approved` (any stage) | `developer`, `pdm` | `approval` |
| `approved` on `tops` (final stage) | `rr-manager`, `admin` | `deployment` |
| `revise` | `developer`, `pdm` | `stage` |

### 8.6 Teams, ARB, Notifications, Approvals

| Domain | Endpoints | Ownership |
|---|---|---|
| Saved teams | `GET/POST /teams`, `DELETE /teams/:id` | `owner_id`-scoped; delete checks ownership |
| ARB scratch data | `GET/PUT /arb` | One row per user, upserted wholesale |
| Notifications | `GET/PATCH/DELETE /notifications`, `PATCH /read-all` | Scoped to `target_role`, not per-user (§7.3) |
| Outbound approval requests | `GET/POST/PATCH/DELETE /approval-requests` | `owner_id`-scoped; generic `type` + JSON `data` covers Business/Ranger-Policy/Source/Impact without per-type tables |
| Inbound "My Approvals" | `GET /my-approvals` + per-type PATCH routes | Aggregates owned databases, access requests, impact notifications, ARB meetings in one response |

### 8.7 AI agent proxy
`/agents/*` reverse-proxies to `AGENT_APP_URL` with a server-to-server token (§9.6); 60s timeout → `504`, upstream failure → `502`.

### 8.8 End-to-end RR lifecycle — data flow

RR creation through TOPs sign-off, across the three approval stages — see the PlantUML render below. Each arrow into `DB` is an independently committed statement (§7.1); there's no wrapping transaction across a stage transition and its notification fan-out (§10.5).

Source: `docs/diagrams/sequence-rr-approval-flow.puml`.

![RR Portal RR creation and approval sequence diagram](diagrams/sequence-rr-approval-flow.png)

### 8.9 Data Flow Diagram (DFD)

Complementary view to §8.8 — every process's inputs/outputs against the data stores in §7.2. A Level 0 context diagram plus two Level 1 fragments. Sources: `docs/diagrams/dfd-context.puml`, `dfd-rr-lifecycle.puml`, `dfd-ai-chat-deployment.puml`.

![RR Portal level 0 context diagram](diagrams/dfd-context.png)
![RR Portal level 1 DFD — RR lifecycle and approvals](diagrams/dfd-rr-lifecycle.png)
![RR Portal level 1 DFD — chat, deployment and AI assistance](diagrams/dfd-ai-chat-deployment.png)

---

## 9. AI Subsystem Design — `rr-agent`

A separate Python service (FastAPI + LangGraph) with its own deployment artifact and test runtime.

### 9.1 Purpose
Two capabilities, both designed to **never bypass human review**:
1. **Drafting** — propose RR form/document field values from a brief or conversation.
2. **Validation** — audit a filled draft for a reviewer role and return severity-tagged findings, without editing anything.

### 9.2 Two API surfaces
- **Graph-driven, SSE-streamed** (`/agents/stream`, `/agents/resume`, checkpoints) — the original design: per-section human-in-the-loop review with time-travel and context compaction. Its frontend components (`ChatThread.tsx`, `DraftCard.tsx`, `ContextBudgetRail.tsx`) exist but aren't wired into any routed page (§15).
- **Turn-based** (`/agents/chat`, `/agents/validate`) — what's actually live, consumed via `rrAgentClient.ts`. One request, one JSON response, no checkpointing.

Both share the same graph and prompts (`graph.py`), so reconnecting the graph-driven UI is frontend work against an already-built backend contract.

### 9.3 LangGraph state machine

Source: `docs/diagrams/langgraph-state-machine.mmd`.

![RR Portal rr-agent LangGraph state machine diagram](diagrams/langgraph-state-machine.png)

| Node | Behavior |
|---|---|
| `ground` | Queries Unity Catalog for table-name matches and the `rrs` table for likely duplicates; best-effort, degrades to empty results on failure. Mock mode returns canned rows. |
| `draft_all` | LLM drafts 5 section cards from the brief + grounding context; falls back to a canned draft if parsing fails. |
| `review_loop` | `interrupt()`s on the next unaccepted section. Resume actions: `accept`, `edit`, or `message` (LLM revises, loops back to the same section). |
| `compact` | Past a message-count threshold, folds older turns into one summary `AIMessage` to bound token usage. |
| `approvals_start` → stage nodes | Heuristic pre-checks (PII terms, deployment automation) feeding the agent's own summary — **separate from** the real `rr_approval_stages` state machine in §8.2/§8.5. |

### 9.4 State persistence
Default is `MemorySaver` (in-process, lost on restart). If `DATABASE_URL` points at Postgres, `AsyncPostgresSaver` persists checkpoints to Databricks Lakebase instead — **not currently wired into the deployed `app.yaml`** (§15), so production runs on `MemorySaver` today.

### 9.5 Turn-based endpoints

| Endpoint | Request | Response |
|---|---|---|
| `POST /agents/chat` | `{ thread_id, messages, form_state, page }` | `{ reply, page, fields }` — never writes to the app DB; frontend applies `fields` after the fact |
| `POST /agents/validate` | `{ thread_id, reviewer_role, form_state, message }` | `{ reply, recommendation, findings: [{page, field, severity, message}] }` |

Both degrade to a canned response on LLM-JSON parse failure rather than 500ing.

### 9.6 Cross-service authentication (Node backend <-> rr-agent)
The browser never calls `rr-agent` directly (its origin sits behind Databricks' own OIDC login) — the Node backend proxies every call, attaching a server-to-server token while forwarding the user's JWT unchanged. See the PlantUML render below.

**Thread ownership:** first caller to reference a `thread_id` owns it (`_check_thread_access`); others get `403`. First-write-wins in an in-memory dict — doesn't survive a process restart.

**Rate limit:** 120 req/60s per user, in-memory — same multi-instance gap as the login limiter (§10.4).

Source: `docs/diagrams/sequence-ai-agent-proxy.puml`.

![RR Portal AI agent cross-service auth sequence diagram](diagrams/sequence-ai-agent-proxy.png)

### 9.7 Observability & offline mode
MLflow autologging exists but is **disabled in production** (`DISABLE_TRACING=1`) — a prior fix after synchronous trace export stalled async chat responses; audit-level logging covers thread/chat/validate calls instead. Both the LLM and Unity Catalog grounding fall back to canned responses when `DATABRICKS_MODEL=mock` or credentials are absent, which is what makes CI's `test-agent` job and local dev possible without live credentials.

---

## 10. Security Architecture

### 10.1 Authentication model
Stateless JWT, two supported algorithms:
- **HS256** (current default) — server refuses to start with a secret under 32 chars.
- **RS256** — preferred once provisioned; **not yet rolled out** (§15). Verification tries RS256 first, falling back to HS256, so a future cutover doesn't invalidate tokens issued the day before.

Tokens (`userId, username, role, name`, 7-day expiry) are verified independently by both the Node backend and `rr-agent` against shared secret material — no runtime dependency between the two services per request.

### 10.2 Authorization model
Role is embedded in the JWT and **re-checked server-side on every sensitive route** — the frontend's `RolePicker` has zero effect on what the API allows.

- `requireRole(...roles)` — hard allow-list, `admin` always passes.
- `canApproveStage(role, stageId)` — stage-specific allow-list (§3 RACI), enforced inside the stage-transition handler.
- Resource-level checks via `WHERE owner_id = ?` predicates — a user can't reach another user's records by guessing an ID.

### 10.3 Threat model (STRIDE-lite)

| Category | Vector | Mitigation | Residual risk |
|---|---|---|---|
| Spoofing | Forged JWT / username enumeration | Signed 7-day tokens over TLS; constant-time bcrypt compare against a dummy hash | No revocation list — a stolen token is valid until expiry |
| Tampering | Unauthorized stage transition / SQL injection | Server-side `canApproveStage`; parameterized queries throughout | JWT `role` trusted once signature-verified; not fuzz-tested |
| Repudiation | "I didn't approve that" | Every transition attributed + timestamped | Attribution is by `name` string, not a stable FK |
| Info disclosure | `/debug` endpoint | **None — active gap.** Unauthenticated, leaks host/token/warehouse info | Remove or gate behind `requireRole("admin")` |
| DoS | Login brute-force / agent request flooding | Rate-limited (10/15min/IP; 120/60s/user), in-memory | Not enforced across instances (§10.4) |
| Elevation of privilege | Non-admin attempting admin action | Additive-only bypass on verified `role` claim | None significant |

### 10.4 Rate limiting — known gap
Both rate limiters (login, agent) are process-local. On Vercel, each cold-started instance gets its own counter, so the effective limit scales with concurrent instances. Acceptable at current traffic; needs a shared store (Redis/Lakebase) before scaling or facing adversarial traffic.

### 10.5 Data integrity — lack of transactions
The Statements REST API has no multi-statement transaction context. `POST /rrs` alone is 4+ independent round-trips (RR, members, stages, notifications); a mid-sequence failure leaves partial state with no rollback. Unmitigated — prioritize before write volume or network reliability gets worse (§15).

### 10.6 Secrets handling
Nothing committed to the repo (`.env` gitignored, `.env.example` documents keys without values). Databricks Apps pulls from a named secret scope at deploy time; GitHub Actions holds deploy-time secrets scoped to `production`.

---

## 11. Non-Functional Requirements

### 11.1 Performance
No formal SLA. Enforced timeout/poll budgets:

| Budget | Value |
|---|---|
| SQL statement sync wait before polling | 50s |
| SQL statement poll interval | 500ms |
| `dbReady` wait before `/auth/login` 503s | 1s |
| Unity Catalog grounding timeout | 15s |
| `/agents/*` proxy timeout (TTFB) | 60s |
| Chat polling interval | 5s |

Should get explicit p50/p95 targets per endpoint class before other teams depend on it.

### 11.2 Scalability
Current volume (single-digit RRs, 7 users) is well below any threshold needing optimization — deliberately no caching, no connection pooling, no pagination (YAGNI). Known ceilings: unpaginated `GET /rrs` degrades linearly with RR count; chat polling scales with open panels × time, not message frequency; the Statements API's per-call HTTP round-trip is higher-latency than a pooled connection would be.

### 11.3 Availability & resilience
Warehouse cold-start (2–5 min) is absorbed via retry-with-backoff on the long-lived deployment target; the Vercel Function retries once per cold start, relying on cached `dbReady`. `/health` is liveness-only; `/auth/login` is the de facto readiness gate. The agent proxy times out (`504`) rather than hanging. No documented recovery procedure for a warehouse outage beyond that retry.

### 11.4 Observability
Request logging only (`hono/logger()`, stdout). No metrics, dashboards, or alerting. AI tracing exists but is disabled in prod (§9.7). The least mature dimension of the system — first place to invest before treating this as tier-1.

### 11.5 Maintainability
Consistent per-domain route structure and a shared `FormPrimitives.tsx` keep new work straightforward. Two orphaned code paths add cognitive load without value: the graph-driven agent UI (§9.2) and `RRSubmissionPage.tsx` (§15) — both candidates for deletion or reconnection.

### 11.6 Compliance & audit
Every stage transition is timestamped and attributed; access requests require justification/denial reasons. No SOC2/HIPAA claim is made anywhere — this is an internal tool, not a certified compliance system.

---

## 12. Testing Strategy

| Layer | Framework | Covers | Gap |
|---|---|---|---|
| Backend integration | Vitest | Login flow, stage-authorization matrix, RR/team CRUD | Requires a **live** Databricks warehouse; `test-backend` is `continue-on-error` in CI |
| Frontend unit | Vitest (node env) | Pure-function logic only | No component-render coverage — relies on E2E instead |
| E2E | Playwright | Auth, nav, form validation, persistence, RR-type switching | Sequential (shared server state), not parallelized |
| AI agent contract | pytest | Chat/validate/UC contracts against the mock LLM | Validates mock-path shape, not live-model output quality |

**Gap:** four independent test runtimes with no shared gate requiring all to pass before merge — `type-check` and `test-backend` don't block `main` today.

---

## 13. CI/CD Pipeline

Source: `docs/diagrams/cicd-pipeline.mmd`.

![RR Portal CI/CD pipeline diagram](diagrams/cicd-pipeline.png)

- `test-backend` and `type-check` are non-blocking — a signal, not a gate.
- `test-agent` installs deps inline rather than from `requirements.txt` (drift risk).
- Deploys **only** the Databricks Apps bundle; Vercel deploys independently via its own git integration, outside this pipeline.
- No automated rollback — reverting means `git revert` + redeploy, or a manual `bundle deploy` from a prior commit.

---

## 14. Risk Register

| # | Risk | Impact | Owner action |
|---|---|---|---|
| R1 | `/debug` leaks Databricks connectivity details, unauthenticated | Medium | Remove or gate behind `requireRole("admin")` |
| R2 | In-memory rate limiters don't hold under multi-instance concurrency | Medium | Move to a shared store before scaling |
| R3 | No multi-statement transactions — partial writes leave orphaned state | High | Add compensating cleanup, starting with `POST /rrs` |
| R4 | Dual deployment targets, no declared primary, independent config | Medium-High | Designate a primary/failover and document the promotion path |
| R5 | RS256 rollout incomplete — all tokens still HS256 | Low today | Provision keys, flip default, retain HS256 verify until old tokens expire |
| R6 | Agent's Lakebase checkpointer likely not provisioned in prod | Low-Medium | Decide if durable AI memory is required; provision `DATABASE_URL` if so |
| R7 | Backend tests require live Databricks and are non-blocking in CI | Medium | Add a mock/fixture layer, or accept as permanent policy |

---

## 15. Technical Debt & Open Issues

| Item | Resolution |
|---|---|
| `/debug` route — unauthenticated diagnostic endpoint | Remove |
| Orphaned agent UI (`ChatThread`, `DraftCard`, `ContextBudgetRail`) | Reconnect or delete |
| `RRSubmissionPage.tsx` — superseded by `RRApprovalPage` | Delete if confirmed unreferenced |
| Stray `server/rr_portal.db*` WAL files (pre-Databricks) | Safe to delete |
| CI installs agent deps inline, not from `requirements.txt` | Point the workflow at the requirements file |
| No API versioning | Low urgency at single-client scale |
| Inconsistent request validation (only `/auth/login` uses Zod) | Extend Zod to mutation routes |
| No distributed rate limiting | See R2 |
| No transactional writes | See R3 |

---

## 16. Appendices

### 16.1 Environment variable reference

**Node backend:** `JWT_SECRET` (or `JWT_PUBLIC_KEY`), `ALLOWED_ORIGINS`, `PORT` (3001), `AGENT_APP_URL`, `DATABRICKS_HOST`/`TOKEN`/`SQL_PATH`/`SCHEMA`, `DATABRICKS_CLIENT_ID`/`SECRET` (M2M, auto-injected on Databricks Apps), `E2E` (relaxes rate limiting for Playwright).

**`rr-agent`:** `JWT_SECRET`/`JWT_PUBLIC_KEY` (must match Node), `ALLOWED_ORIGINS`, `DATABRICKS_HOST`/`TOKEN`/`SQL_PATH`/`SCHEMA` (falls back to mock if absent), `DATABRICKS_MODEL` (or `mock`), `DATABASE_URL` (enables Lakebase checkpointer if set), `DISABLE_TRACING` (`1` in prod), `AGENT_PORT` (8000).

### 16.2 Demo credentials

| Username | Password | Role |
|---|---|---|
| `developer` | `dev123` | developer |
| `pdm` | `pdm123` | pdm |
| `rr-manager` | `mgr123` | rr-manager |
| `rr-team` | `team123` | rr-team |
| `privacy` | `priv123` | privacy |
| `tops` | `tops123` | tops |
| `admin` | `admin123` | admin (upserted on every server start) |

### 16.3 Local development quick-start
```bash
npm run dev                                          # Frontend — :5173
cd server && npm install && npm run dev               # Backend — :3001 (needs Databricks creds)
cd rr-agent && pip install -r requirements.txt && uvicorn app:app --reload   # AI agent — :8000 (optional)

npm test                          # frontend unit
cd server && npm test             # backend integration (live Databricks)
npm run test:e2e                  # Playwright
cd rr-agent && pytest tests/ -v   # agent contract tests (mock LLM)
```

---

## 17. Goals and Non-Goals

### 17.1 Goals
- One authoritative RR status, queryable at any time.
- Server-enforced approval order (`canApproveStage`), not just UI-suggested.
- Durable, attributed audit trail on every transition and chat message.
- AI-assisted drafting that never writes to the DB directly or bypasses human accept.
- Deployable on either Vercel or Databricks Apps from one codebase.

### 17.2 Non-Goals
- Not a general-purpose workflow/BPM engine — purpose-built for RR approvals.
- Not multi-tenant — single org, one workspace, one schema.
- Notification read/dismiss state isn't per-user (§7.3) — future work, not current scope.
- No offline mode — every operation needs network reachability to the warehouse.
- Not a certified compliance system — no SOC2/HIPAA claim.
- No message queue or async job runner — synchronous request/response throughout.

---

## 18. Requirements

### 18.1 Functional requirements

| ID | Requirement |
|---|---|
| FR1 | User authenticates and receives a role-bearing JWT |
| FR2 | Developer/PDM creates an RR with an auto-assigned ID and default pipeline |
| FR3 | RR form/document content is stored per-RR and editable by its authors |
| FR4 | Only an authorized role can transition a given stage; enforced server-side |
| FR5 | A stage transition auto-notifies the relevant roles |
| FR6 | A reviewer can attach per-field revision notes when bouncing an RR back |
| FR7 | Source-access requests require justification; denials require a reason |
| FR8 | TOPs can record deployment execution details against an RR |
| FR9 | AI assistant drafts and audits RR content conversationally, grounded in real table names, without auto-submitting or editing |
| FR10 | Admin can bulk-approve/override any stage and view a system-wide dashboard |
| FR11 | Users can save and reuse team member templates |

### 18.2 Non-functional requirements
Fully covered by 10–11 (security, performance, scalability, availability, observability, maintainability, compliance) — not restated here.

---

## 19. Alternatives Considered

| Decision made | Rejected/deferred alternative | Why |
|---|---|---|
| Modular monolith + one AI microservice | Full microservices per domain | No scaling need at this persona/volume; `rr-agent` split was justified by a real runtime/auth boundary |
| SQL Statements REST API | JDBC/ORM | Doesn't bundle into a serverless Function; keeps the data plane identical across both deploy targets, at the cost of per-call HTTP overhead |
| JWT, stateless auth | Server-side sessions | One token verifies identically against two independent services with no shared session store |
| Chat via 5s polling | SSE push (already built for the agent) | Shipped correctly with no pub/sub layer to build; SSE would hit the same multi-instance gap as the rate limiter |
| LangGraph state machine | Plain prompt loop | Needed a human-in-the-loop pause per section, which a prompt loop can't express |
| Dual-hosting (Vercel + Databricks Apps) | Single target | Vercel for fast static hosting, Databricks Apps for a long-lived process co-located with the AI service and warehouse; cost is two config surfaces with no declared primary (R4) |

---

## 20. Dependencies

### 20.1 External platform dependencies

| Dependency | Role | Failure mode |
|---|---|---|
| Databricks SQL Warehouse | Sole persistence layer | All reads/writes fail; `/auth/login` 503s until ready |
| Databricks Model Serving | LLM inference | Falls back to mock only if explicitly configured — a live outage otherwise surfaces as an agent error |
| Unity Catalog | Grounding queries | Best-effort — degrades to empty results, doesn't block drafting |
| Databricks Lakebase | Optional agent checkpointer | Not provisioned in `app.yaml`; absence just means `MemorySaver` (R6) |
| Databricks Apps / Vercel | Host the two live production targets | See R4 — no declared primary |
| GitHub Actions | CI + CD to Databricks Apps | No automated deploy to Databricks Apps without it; Vercel unaffected |

### 20.2 Key libraries
**Frontend:** React, Vite, TanStack Query, Tailwind v4, shadcn/ui, `@carbon/icons-react`. **Backend:** Hono, `jsonwebtoken`, `bcryptjs`, `hono-rate-limiter`, Zod. **AI:** FastAPI, LangGraph, LangChain, MLflow (disabled in prod, §9.7).

### 20.3 Team/ownership dependencies
No externally-owned platform/SRE/on-call team is documented — the seven personas are the system's users, not its operators. Fine for current internal-tool scope; worth closing (a named "who pages when the warehouse is down" owner) before other teams depend on this.