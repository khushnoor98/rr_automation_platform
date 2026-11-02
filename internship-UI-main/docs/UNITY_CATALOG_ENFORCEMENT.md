# Unity Catalog Enforcement in the Proposed Architecture

> **Status:** Working draft — to be revisited.
> **Scope:** How Unity Catalog utilities (governed tags, ABAC policies, data classification) are applied in the proposed Databricks-native architecture for the RR Portal.

---

## 1. Scope and Enforcement Boundaries

### 1.1 Where Unity Catalog Applies

| Layer | Governed by UC? | Control mechanism |
|---|---|---|
| Lakebase (live operational writes) | **No** — registers as a read-only metadata mirror only | Application-layer authorization |
| Silver (cleaned operational history) | Yes | Row-level filters |
| Gold (governed consumption layer) | Yes | Row filters + column masks |
| Vector Search index | **No** — does not enforce row/column permissions | Identity filter applied by the application at query time |

### 1.2 Blocking Prerequisite

- `form_data` and `flags` are persisted as JSON strings; Unity Catalog tags attach to **columns**
- No column-level classification or masking is possible until the Silver layer explodes these into typed columns
- **The medallion pipeline is a precondition for the governance layer, not a parallel workstream**

### 1.3 Governing Principle

> Masking is confined to the consumption layer. **No field of an RR document is masked from the teams executing the workflow** — every checklist field exists so that the Developer/PDM, RR Team, Privacy and TOPS can perform their review. Masking there is friction without risk reduction.

---

## 2. Governance Model

### 2.1 Governed Tags

| Tag | Level | Values | Assigned by | Purpose |
|---|---|---|---|---|
| `data_domain` | Schema | `rr_portal` | Manual, once | Scopes policies to the RR estate, including future tables |
| `data_classification` | Column | `employee_pii`, `infra_sensitive` | Auto-classifier / Silver pipeline | Inventory and audit only — never referenced by a policy |
| `consumption_masking` | Column | `mask`, `never_mask` | Explicit human decision | The sole enforcement tag; effective at Gold only |

- Schema-level tags inherit to all child tables, present and future
- Column-level tags do not inherit — hence automated classification
- Separating inventory tags from the enforcement tag ensures a newly-detected column cannot silently become masked

**The three tags, and the job each one does:**

| Tag | Job |
|---|---|
| `data_domain` | The **fence** — which tables are in scope |
| `data_classification` | The **inventory** — where sensitive data is |
| `consumption_masking` | The **decision** — what actually gets masked |

Separating these three is the whole design. Collapsing any two of them reintroduces a failure mode.

#### 2.1.1 `data_domain = rr_portal`

**Level:** Schema · **Assigned:** manually, once · **Referenced by:** policy scope

- Applied to the schema, not individual tables — schema tags **inherit to every child table, including tables created later**
- This is what makes "policies apply to future tables" true. The workflow generates new tables per RR; without a schema-level fence, policies would be attached to objects by hand indefinitely
- Purely a boundary marker — it classifies nothing and masks nothing
- Single value today; more are needed only if other applications later share the metastore

```sql
SET TAG ON SCHEMA main.rr_portal_silver data_domain = 'rr_portal';
SET TAG ON SCHEMA main.rr_portal_gold   data_domain = 'rr_portal';
```

#### 2.1.2 `data_classification = employee_pii | infra_sensitive`

**Level:** Column · **Assigned:** auto-classifier (PII) + Silver pipeline (infra) · **Referenced by policies:** never

- Column-level because sensitivity is a property of a field, not a table — `rrs` holds both a title (not sensitive) and email addresses (personal data) in the same row
- Exists to answer *"where is our sensitive data?"* — an audit artefact the system currently has no equivalent of
- **Deliberately never read by any policy.** Its only consumers are `system.data_classification.results`, the coverage dashboard, and the gap-detector query

Two values, deliberately:

| Value | Source | Why kept |
|---|---|---|
| `employee_pii` | Auto-classifier finds it | Free, and carries a real audit obligation |
| `infra_sensitive` | Silver pipeline assigns it | Not a compliance category, so the classifier cannot detect it — but it is the same exposure class as Finding #3 |

Dropped: `business_confidential` (no masking planned, no obligation — pure noise) and `data_sample` (samples are Excel attachments, not columns; nothing to tag).

Columns receiving them:

- `employee_pii` → `rr_members.email`, `chat_messages.sender_email`, `notifications.recipient`, `source_information_owner`, `business_end_users`, `arb_attendees`, `created_by`, `last_edited_by`, `rr_team_member`
- `infra_sensitive` → `source_path`, `destination_path`, `ad_group_user_info`, `connectivity_info`, `cicd_location`, `kafka_topics`, `es_index`, `job_mapping`, table-name fields

#### 2.1.3 `consumption_masking = mask | never_mask`

**Level:** Column · **Assigned:** explicit human decision · **The only tag any policy reads**

**Why this exists as a separate tag — the critical point:**

If the mask policy read `data_classification` directly, then the moment the classifier tagged a new column `employee_pii`, that column would **immediately and silently become masked** — including `created_by`, which the classifier will correctly identify as personal data, blanking the Owner column on RR Status and Release Pipeline.

Splitting the tags means **detection can never cause enforcement.** A column becomes masked only when a human records that decision.

**Why tag `never_mask` explicitly instead of leaving columns untagged:**

1. Self-documenting — an auditor can see the decision was made, not merely omitted
2. It enables the completeness control: *classified as sensitive + no `consumption_masking` value = undecided*, which is the gap-detector's entire logic

**Why the name:** it states its own scope. A policy referencing `consumption_masking` cannot be attached to a Silver/operational table without the contradiction being obvious in the statement itself.

```sql
-- Attribution — protected by explicit declaration
SET TAG ON COLUMN main.rr_portal_gold.rr_history.created_by       consumption_masking = 'never_mask';
SET TAG ON COLUMN main.rr_portal_gold.rr_history.last_edited_by   consumption_masking = 'never_mask';
SET TAG ON COLUMN main.rr_portal_gold.rr_stages.approved_by       consumption_masking = 'never_mask';
SET TAG ON COLUMN main.rr_portal_gold.rr_chat.sender_email        consumption_masking = 'never_mask';

-- Named within a document — masked at Gold only
SET TAG ON COLUMN main.rr_portal_gold.rr_doc.source_information_owner consumption_masking = 'mask';
SET TAG ON COLUMN main.rr_portal_gold.rr_doc.business_end_users       consumption_masking = 'mask';
SET TAG ON COLUMN main.rr_portal_gold.rr_doc.arb_attendees            consumption_masking = 'mask';
```

These are applied on **Gold objects only**. The same logical fields in Silver carry no `consumption_masking` tag at all, which is what enforces decision 6.1 — nothing in an RR document is masked from the workflow teams.

### 2.2 Attributes Available to Policies

| Attribute type | Example | Status |
|---|---|---|
| Data — governed tags | `has_tag_value('consumption_masking','mask')` | GA |
| Identity — group membership | `IS_ACCOUNT_GROUP_MEMBER('rr_privacy')` | GA |
| Identity — IdP-sourced | `has_identity_attribute_value('department','Privacy')` | Beta |
| Context — request origin | `has_context_attribute_value('request.is_on_behalf_of','true')` | Beta |

- Tags are one **type** of attribute, not a synonym for it: data attributes are tags you create; identity attributes are provisioned from the IdP; context attributes are supplied by the request
- Row-level conditions evaluate **column values** (e.g. `privacy_status`), not tags
- `SESSION_USER()` is the supported function; `current_user()` is deprecated

---

## 3. Access Control Policies

### 3.1 Operational Layer — Row-Level Visibility Only

**Policy 1 — Stage-gated record visibility**

- Encodes swimlane steps 8, 9 and 11 directly into the data layer
- Privacy sees an RR only once routed to Privacy; TOPS only after Privacy approval
- Minor RRs generate no Privacy stage and are therefore invisible to Privacy with no special-case logic
- **No column masking is applied at this layer**
- Addresses Findings #1 and #4 · Status: **GA**

```sql
CREATE FUNCTION rr_stage_visibility(owner_email STRING, privacy_status STRING)
RETURN IS_ACCOUNT_GROUP_MEMBER('rr_admins')
    OR IS_ACCOUNT_GROUP_MEMBER('rr_team')
    OR owner_email = SESSION_USER()
    OR (IS_ACCOUNT_GROUP_MEMBER('rr_privacy') AND privacy_status IS NOT NULL)
    OR (IS_ACCOUNT_GROUP_MEMBER('rr_tops')    AND privacy_status = 'approved');

ALTER TABLE silver_release_requests
SET ROW FILTER rr_stage_visibility ON (owner_email, privacy_status);
```

### 3.2 Consumption Layer — Column Masking

**Rationale:** Gold, Genie and the retrieval index expose RR content to an audience wider than the workflow participants. A dashboard consumer or an AI-retrieved "similar past RR" reaches users who were never party to that release.

**Policy 2 — Mask individuals named within documents (Gold only)**

- Applies to Source Information Owner, Business End Users, ARB Attendees
- **Never applies to creator, approver or chat-sender identities** — that attribution is the control the system exists to provide
- Status: **GA**

```sql
CREATE POLICY mask_named_individuals_gold
ON SCHEMA main.rr_portal_gold
COLUMN MASK mask_personal_name
TO `account users`
FOR TABLES
MATCH COLUMNS has_tag_value('consumption_masking','mask') AS m
ON COLUMN m;
```

**Policy 3 — Restrict infrastructure detail (Gold only)**

- Covers Data Paths, AD Group/User Info, Connectivity Info, CI/CD Location, Ranger policy references
- Same exposure class as Finding #3; unmasked for RR Team, TOPS and admin
- Status: **GA**

**Policy 4 — Identity-filtered retrieval**

- Vector Search does not enforce per-user permissions; documented guidance is application-level filtering via the `filters` parameter
- Retrieval must be constrained by the caller's verified identity before results are returned

### 3.3 Identity Enforcement — Target State

**Policy 5 — Require forwarded user identity for governed reads**

- Rejects reads performed under the application's shared service principal
- Converts a coding discipline into a platform-enforced property
- Status: **Beta** — recorded as target state

```sql
RETURN CASE WHEN has_context_attribute_value('request.is_on_behalf_of','true')
            THEN v ELSE '***SERVICE-PRINCIPAL ACCESS DENIED***' END;
```

---

## 4. Data Classification

### 4.1 Purpose

- Run for **inventory and audit evidence**, not enforcement
- Produces a continuously maintained record of where personal data resides — an artefact the system currently has no equivalent of
- LLM-based scanner evaluating column **contents**; GA (custom classifiers and detection exclusions: Beta)

### 4.2 Operation

- Enabled per catalog, scoped to "all selected and future schemas"
- Incremental and continuous; new tables and columns scanned typically within 24 hours
- **No approval gate exists** — where auto-tagging is Active, tags are applied and reviewed after the fact

### 4.3 Coverage Assessment

| Data category | Automatically detected |
|---|---|
| Employee PII — team emails, chat sender, Source Owner, Business End Users | **Yes** — built-in PII/GDPR categories |
| Infrastructure detail — data paths, AD groups, connectivity, CI/CD | **No** — not a compliance category; requires pipeline-assigned tagging |
| Production data samples — Table Sample, Test Result screenshots | **No** — scans tables only; cannot read attachments |

> **Material finding:** the highest-risk content in the RR document set — production data samples attached as spreadsheets and screenshots — lies entirely outside the reach of classification and masking. The applicable controls are storage-location access restriction and a process requirement that samples be de-identified before attachment.

### 4.4 Controlled Rollout

| Phase | Action | Access impact |
|---|---|---|
| 1 | Classification ON, auto-tagging OFF | None — detection report only |
| 2 | Review detections; exclude false positives | None |
| 3 | Enable auto-tagging for agreed categories | None — tags carry no enforcement |
| 4 | Apply Gold masking policies incrementally | Consumption layer only |
| 5 | Standing review cadence | Ongoing |

- **Known false-positive:** `created_by`, `last_edited_by` and `rr_team_member` will be classified as PII, correctly. They must carry `consumption_masking = never_mask` to protect the Owner and RR Team Member columns on RR Status and Release Pipeline.
- **Completeness control:** any column classified as personal data but carrying no `consumption_masking` decision is surfaced as a gap. Scheduled as a Lakeflow job; the output is both the review queue and the audit artefact.

### 4.5 Ownership, Permissions and Cost

- **PII review:** Privacy team — a formalisation of the judgement they already exercise manually at step 9
- **Infrastructure review:** RR Team / platform
- **Permissions:** catalog `MANAGE` to enable; `USE CATALOG` + `APPLY TAG` + `ASSIGN` for auto-tagging. Only account admins hold `MANAGE`/`ASSIGN` on classification tags by default — delegation is a required action
- **Cost:** serverless compute; initial scan is the highest cost, subsequent scans incremental. Attributable via `system.billing.usage`, Billing Origin Project = Data Classification

---

## 5. Current Versus Proposed Enforcement

| Control | Current implementation | Proposed |
|---|---|---|
| Authentication | JWT verified — `auth.ts:44` | Platform identity replaces shipped demo credentials |
| Role authorisation | `requireRole()` — allow-list; admin bypasses all checks | Group membership evaluated per query |
| Record ownership | **Existence check only** — `SELECT id FROM rrs WHERE id = ?` (`rrs.ts:260`) | Row filter applied to every query |
| Ownership precedent | Correct pattern present in **1 of ~20 handlers** (`approvals.ts:38`) | Independent of per-handler discipline |
| Approval routing | `canApproveStage()` validates stage **type**, not stage **assignment** (`auth.ts:74`) | Stage-gated row filter |
| My-Approvals writes | `UPDATE … WHERE id = ?` — no ownership or existence check (`approvals.ts:127`) | Governed at the data layer |
| Sender identity | Taken from request body (`chat.ts:57`) | Derived from verified identity; platform audit log as independent record |
| Field-level sensitivity | No concept exists — single JSON blob | Column tags; masking at consumption layer |
| Database identity | One shared credential for all users | Per-user forwarded identity |
| Access audit | Server logs only | `system.access.audit`, independent of application code |
| New tables and columns | Manual grants per object | Policy applies automatically by tag |
| Personal data inventory | None | `system.data_classification.results` |

---

## 6. Design Decisions Recorded

**6.1 No masking within RR documents.** Every checklist field exists to support a review decision by one of the five workflow teams. Masking at the operational layer introduces friction without reducing risk, and would obstruct the process the system exists to run. Masking is applied at Gold only, where the audience broadens beyond the workflow.

**6.2 Attribution is never masked, at any layer.** Creator, approver and chat-sender identities constitute the audit trail. Findings #1 and #2 are accountability failures; masking attribution would reproduce the same harm deliberately.

**6.3 Classification is decoupled from enforcement.** Classification tags serve inventory and audit; a separate, deliberately assigned tag governs masking. A newly-classified column therefore cannot become masked without a recorded human decision.

**6.4 RR type is not a tagging candidate.** Tags describe columns and tables; RR type is a row value in `rrs.type`. The only governance-relevant distinction — that Minor RRs bypass Privacy — is already expressed by stage status, since a Minor RR generates no Privacy stage. Type requires no policy representation.

**6.5 Unity Catalog does not secure the live write path.** Lakebase is governed as a read-only metadata mirror. Findings #1, #2 and #4 must be remediated in application code; Unity Catalog provides defence in depth over the analytical copy and an independent audit record, not a substitute fix.

---

## 7. Open Items

- [ ] Confirm whether a single `MATCH COLUMNS` expression can require two tags on the same column (documented example binds two *different* columns) — the two-namespace design above deliberately avoids needing this
- [ ] Confirm exact schema of `system.data_classification.results` and the `information_schema` column-tag views, for the gap-detector query
- [ ] Confirm ABAC GA scope — row filtering, column masking, governed tags and classification announced GA 13 May 2026; GRANT-type ABAC policies remain Beta and scoped to Model/serving/MCP/Agent objects
- [ ] Decide delegation of `MANAGE` / `ASSIGN` on classification governed tags (account-admin-only by default)
