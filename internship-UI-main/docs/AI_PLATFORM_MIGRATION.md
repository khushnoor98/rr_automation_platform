# AI Platform Migration — Closing the "One Shared API Key" Gap

**Purpose of this document:** `FINAL_PRESENTATION.md` §2 already names the
target components (AI Gateway, Model Serving, Vector Search,
identity-forwarding auth) and maps them to issues C-1..M-9 at a "why it
works" level. This document goes one level deeper on just the **AI
platform** box: precisely what's built today, what's genuinely missing,
what's buildable right now, and what's blocked on a decision outside
engineering's control — each claim traced to a specific file or a specific
Databricks doc page, not asserted from the diagram alone.

No code changes ship with this document. It's a migration plan for the
team to review and schedule against.

---

## 1. Current state, precisely

### 1.1 Both AI entry points already share one code path

The "Draft with AI" review flow (`DraftCard`/`ChatThread`) and the inline
chat-based form assistant (`FormAssistantView`/`ValidationAssistantView`)
are two different UI surfaces, but both call the same function:
`_make_llm()` in `rr-agent/graph.py:277`. It builds a single
`ChatDatabricks` client, authenticated with the long-lived static
`DATABRICKS_TOKEN` PAT from `.env`. There's no duplicate "drafting"
implementation to reconcile between the two surfaces — one shared client,
used everywhere, including by `summarize_turn()` (§1.3 below). Whatever
fixes the credential path fixes it for every AI-touching feature in the
app at once.

### 1.2 Hosting is already consolidated onto Databricks Apps

An earlier draft of this plan assumed the main portal was hosted on
Vercel, based on `rr-agent/app.yaml`'s `ALLOWED_ORIGINS` listing a
`vercel.app` domain. That was wrong. A full-repo pass found:

- `internship-UI-main/app.yml` (repo root — note `.yml`, not `.yaml`) is
  the portal's own Databricks App spec: `command: node
  server/dist/bundle.mjs`, the same esbuild bundle of `server/index.ts`
  that serves **both** the API routes and the built SPA
  (`serveStatic({root: "dist"})`).
- `internship-UI-main/databricks.yml` bundles `resources.apps.rr_portal`
  and `resources.apps.rr_agent` together under one target.
- `.github/workflows/ci.yml`'s `deploy` job (every push to `main`) runs
  `databricks bundle deploy`, then `databricks bundle run rr_portal` and
  `bundle run rr_agent`. **No Vercel step exists anywhere in CI.**

`vercel.json`, `server/vercel.ts`, `api/handler.mjs`, and `.vercelignore`
are still present in the repo — and still incidentally maintained
(`vercel.ts` picked up the same `ensureChatSenderColumns` change
`index.ts` did) — but nothing deploys them. This is dead-but-tended
tooling, not a live second host. Four docs (`DATABRICKS_ARCHITECTURE.md`,
`SOLUTIONS_DESIGN.md`, `FINAL_REVIEW.md`, `CONTRIBUTION.md`) still assert
dual-hosting as present-tense fact and are now stale on this point;
`rr-agent/app.yaml`'s `ALLOWED_ORIGINS` still carries the old
`internship-ui-gzdf.vercel.app` origin as a leftover CORS allowance.

**Net effect:** the "Serve — Databricks Apps, sole hosting target"
component of the target architecture, and the M-6 finding (dual deploy
targets) it was meant to resolve, are **already achieved** at the
infrastructure level. What's left on this front is cleanup, not a
migration (see Phase 1d).

### 1.3 Vector Search: the write side is already built

The summary feature was built explicitly to feed Vector Search, and it's
further along than a first pass over the target-architecture diagram
would suggest:

- `POST/GET /rrs/:id/summary*` in `server/routes/rrs.ts` is a complete,
  live, end-to-end feature. Generation calls rr-agent's `/agents/summarize`
  → `summarize_turn()` in `graph.py` (same shared `_make_llm()` as
  everything else) to produce `rr_summaries.summary_text`. A creator-only
  sign-off gate — fully wired UI in `RRSummaryPanel.tsx`/`useSummary.ts`:
  generate → approve/reject → content-hash-based staleness detection →
  regenerate.
- **On approval, the endpoint already inserts a row into
  `rr_index_content`** — `content_type='summary'`, `chunk_text` set to the
  summary text, `eligible_at = now()`, `indexed_at = NULL`, `data_domain`
  set from the RR's business vertical for governance filtering. This is
  exactly the eligibility queue `LAKEBASE_SCHEMA.md §10` specifies a sync
  job should drain into Vector Search.
- Both tables (`rr_summaries`, `rr_index_content`) exist and are live, per
  `db/migrations/0001_lakebase_schema.sql`.

**What's genuinely missing** — confirmed absent by search, not assumed:
- No Vector Search index is actually provisioned in the workspace.
- No sync job reads `WHERE eligible_at IS NOT NULL AND indexed_at IS NULL`
  and pushes to it — `indexed_at` is never set anywhere in the code. This
  is the "index refresh" piece of the target diagram's Lakeflow Jobs box,
  and it's real, unbuilt work, not just a config toggle.
- No "search agent" exists. `LAKEBASE_SCHEMA.md`'s own decision log calls
  for a *second* LangGraph graph, sharing rr-agent's service, for
  conversational "find similar RRs." The `rr_search_threads`/
  `rr_search_turns` tables exist in the migration for it, but nothing
  reads or writes them yet.
- `content_type IN ('document_section','table_rows')` rows are never
  written — the schema doc's own decision log defers this explicitly,
  pending an embedding-model choice that hasn't been made.
- **Separate loose end:** `uc.py`'s duplicate-RR check during drafting
  (`ground_node` in `graph.py`) is a different, cruder mechanism — a
  direct keyword `ILIKE` query against `rrs.title` — not connected to the
  summary/`rr_index_content` pipeline at all. Whether duplicate-detection
  eventually moves onto the real Vector Search index, or stays a separate
  cheap check, is an open design question (§4), not a decided merge.

### 1.4 Other partial progress worth knowing about

- `server/lib/databricksAuth.ts` already mints app-to-app OAuth tokens
  (service-principal client-credentials) for Node→rr-agent calls, falling
  back to the static PAT only outside Databricks Apps. The pattern exists;
  it was just never extended to rr-agent's own outbound call to the model
  (Phase 0 closes that).
- Lakebase-backed LangGraph checkpointing (H-6) is live and durable —
  confirms Free Edition's single Lakebase project (§2) is already load-
  bearing infrastructure, not a future ask.

---

## 2. Constraint that reshapes the rest of this plan: Databricks Free Edition

The workspace behind `DATABRICKS_HOST` is Databricks **Free Edition**.
Confirmed directly against
`docs.databricks.com/aws/en/getting-started/free-edition-limitations`:

| Component | Free Edition limit |
|---|---|
| Login / identity | **No SSO or SCIM support at all** — email OTP, "Sign in with Google," or "Sign in with Microsoft" only. No mechanism to federate an org's own IdP. |
| Commercial use | Explicitly **"meant for non-commercial use."** |
| Databricks Apps | Max 3 apps/account; each **auto-stops 24h** after last start/update/redeploy. |
| Model Serving | Pay-per-token foundation APIs only (already in use) — no GPU serving, no provisioned throughput, no custom models. |
| Vector Search | **One AI Search endpoint, one search unit**, no Direct Vector Access — managed-embedding-sync mode only. |
| Lakebase | **One Lakebase project per account.** |
| Lakeflow Jobs | Max 5 concurrent job tasks/account; one active pipeline per pipeline type. |
| AI Gateway | **Not addressed either way** by the limitations page — availability unconfirmed, don't assume. |

The load-bearing fact here: **there is no SSO to migrate login to, on
this workspace tier, regardless of engineering effort.** Everything else
in the table caps scale without blocking anything in §3's "buildable now"
list.

---

## 3. Why identity-forwarding isn't a small patch

```
Real per-user identity at Model Serving / Vector Search / Unity Catalog
        needs
a genuine per-request user OAuth token (x-forwarded-access-token header,
confirmed name — docs.databricks.com/aws/en/dev-tools/databricks-apps/auth)
        which Databricks Apps only injects for
a user who authenticated to the app through Databricks's own SSO/OAuth
        which requires
RR Portal's login to move off its current JWT/demo-credential system
        which requires
a paid (Premium/Enterprise) Databricks workspace with the org's IdP
federated in — Free Edition has no SSO to federate into (§2)
```

Hosting is **not** part of this chain — that's already resolved (§1.2).
The chain bottoms out on a procurement decision, not a code change.

---

## 4. Phased plan

### Buildable now, on Free Edition, no SSO required

**Phase 0 — stop using the raw PAT for the LLM call (code-only).**
Reuse the app-to-app OAuth pattern already proven in
`server/lib/databricksAuth.ts` (service-principal client-credentials) for
`_make_llm()`'s `ChatDatabricks` client in `graph.py`. Doesn't require
SSO — service-principal-to-service-principal, already working elsewhere in
this same app. Closes the "long-lived static credential" finding
(`FINAL_PRESENTATION.md`'s "Service-to-service authentication" row) on its
own. Does **not** by itself achieve per-user identity — Free Edition has
no per-human Databricks token to forward in the first place (§3).

**Phase 1 — AI Gateway (workspace config, verify availability first).**
Not confirmed either way for Free Edition. First concrete step: check the
`databricks-meta-llama-3-3-70b-instruct` serving endpoint's UI for an "AI
Gateway" tab before assuming rate-limit/guardrail/fallback config is
offered on this tier. Cite: `docs.databricks.com/aws/en/ai-gateway/`.

**Phase 1b — Vector Search read side (write side is done, §1.3).**
1. Provision the actual Vector Search index — one endpoint, one search
   unit, managed-embedding sync (no Direct Vector Access on this tier;
   matches what `LAKEBASE_SCHEMA.md §10` already designed around, so
   nothing to redesign).
2. Build the sync job draining `rr_index_content WHERE eligible_at IS NOT
   NULL AND indexed_at IS NULL` into the index, setting `indexed_at` on
   success.
3. Build the search agent — second LangGraph graph per
   `LAKEBASE_SCHEMA.md`'s own decision log, against
   `rr_search_threads`/`rr_search_turns`.
4. Decide (don't assume) whether `uc.py`'s keyword-`ILIKE` duplicate-RR
   check should move onto this index or stay separate.

**Phase 1c — Lakeflow Jobs.** Bronze/silver/gold pipeline plus the index
refresh trigger from Phase 1b — one pipeline, comfortably under the
5-concurrent-task cap.

**Phase 1d — cleanup (hosting is already consolidated, §1.2).** Purely
hygiene, no architectural decision needed:
- Delete `vercel.json`, `server/vercel.ts`, `api/handler.mjs`,
  `.vercelignore`.
- Strip the Vercel-bundling half out of the root `build` script.
- Drop the stale `internship-ui-gzdf.vercel.app` origin from
  `rr-agent/app.yaml`'s `ALLOWED_ORIGINS`.
- Correct or archive `docs/DATABRICKS_ARCHITECTURE.md`,
  `docs/SOLUTIONS_DESIGN.md`, `docs/FINAL_REVIEW.md`,
  `docs/CONTRIBUTION.md` where they assert dual-hosting as current fact.

### Blocked on a paid workspace — not schedulable engineering work

**Phase 2 — login migration.** Replace `JWT_SECRET`-based login with
Databricks-native user OAuth (`databricks apps create/update --json
'{"user_api_scopes": [...]}'`, confirmed scopes include `"sql"`,
`"model-serving"`). Only makes sense once the workspace has real SSO/SCIM
tying RR Portal's 7 roles to actual federated identities — Free Edition's
email-OTP/Google/Microsoft-only login isn't a substitute for an internal
tool's role-based access. Mechanism is confirmed and ready
(`x-forwarded-access-token`, §3) for whenever a Premium/Enterprise
workspace exists; this entry documents the prerequisite, not a task to
schedule now.

**Phase 3 — true identity forwarding.** Thread the per-user token from
Node → rr-agent → `ChatDatabricks`/`uc.py`'s UC SQL calls, replacing the
Phase-0 service-principal client for end-user-triggered calls
(service-principal auth stays for background/system work — index refresh,
Lakeflow-triggered jobs). Depends entirely on Phase 2.

---

## 5. Open questions for the team

- When (if ever) will the org procure a paid Databricks workspace? This
  gates Phase 2/3 entirely — no amount of local engineering work moves it
  sooner.
- Would Databricks SSO actually cover all 7 RR Portal roles (developer,
  pdm, rr-team, privacy, tops, rr-manager, admin) once available, or would
  some need to stay on a separate login path?
- Is there still a live Vercel *project* linked on Vercel's own dashboard?
  The repo shows no deploy wiring to it (§1.2), but a stale git
  integration on Vercel's side isn't visible from the repo alone — worth a
  quick check there independent of this plan.
- Should `uc.py`'s duplicate-RR keyword search move onto the real Vector
  Search index once it exists (§1.3, §4 Phase 1b), or is a cheap
  ILIKE-based first-pass check worth keeping regardless?

---

## Sourcing

Every Databricks-mechanics claim above traces to either a file in this
repo (named inline) or a live doc fetch performed while writing this plan:
`docs.databricks.com/aws/en/agents/`,
`.../agents/custom-agents/author-agent`, `.../ai-gateway/`,
`.../dev-tools/databricks-apps/` (`key-concepts`, `auth`, `app-runtime`),
`.../generative-ai/agent-framework/create-chat-model`,
`.../getting-started/free-edition-limitations`. Where a fetch came back
without concrete detail (AI Gateway's exact client-call shape, its Free
Edition availability specifically), this doc says so explicitly (§4 Phase
1) rather than guessing.
