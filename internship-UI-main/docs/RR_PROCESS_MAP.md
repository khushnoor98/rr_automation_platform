# RR Process Map — As-Is Workflow vs. the Portal's Model

Source: <https://jio-internship.vercel.app/> — "Normal RR Process Map", a five-lane swim-lane diagram of the **manual** release process, plus two reference modals (Step 2 work items, Step 5 document checklist).

This document records that process and then does the part the diagram can't: **maps it onto what the RR Portal actually implements**, and flags where the two disagree. Companion to `SOLUTIONS_DESIGN.md` §2 (Business Background), which describes the same process in prose.

---

## 1. Lanes and actors

| # | Lane | Role in the flow |
|---|---|---|
| 1 | **Developer / PDM** | Authors everything — use case, ARB, RR task, RR document, post-deploy data entry |
| 2 | **Release Team Manager** | Dispatch only: receives the task, assigns it into the RR team, routes the handover |
| 3 | **Release Team** | The workhorse — form review, RR number, doc approval, pipeline, privacy ping, TOPs handover, final validation and close |
| 4 | **Privacy Team** | Single gate: confirms no PII exposure |
| 5 | **TOPS Team** | Deployment execution, BCR code issuance, handover back |

Note that Developer and PDM share **one lane**. The portal splits them into two distinct roles with different sidebars — a deliberate refinement, not a mismatch.

---

## 2. Systems of record

The process spans four external systems, with no single owner of end-to-end state — the core problem the portal exists to solve.

| System | Used for | Steps |
|---|---|---|
| **DataKatalogam** | Use case, Business ARB, entity linking, data dictionary | 1a, 1b, 13-ii, 13a, 13b, 13c |
| **Azure DevOps** | RR task, work items, RR number, status field | 2, 3a, 3b, 4b, 6b, 7, 10, 14 |
| **Microsoft Teams** | Privacy notification | 8 |
| **Offline (Word/Markdown)** | The RR document itself | 5 |

---

## 3. The 14 steps

```
1a  Link / Create Use Case ............ Dev/PDM   · DataKatalogam
1b  Link / Create Business ARB ........ Dev/PDM   · DataKatalogam   (Normal RR only)
2   Fill RR Task ...................... Dev/PDM   · Azure DevOps    → New
3a  Assign task to RR manager ......... Dev/PDM   · Azure DevOps    → New
3b  Assign task to RR team ............ RR Mgr    · Azure DevOps    → In Progress
4   ◆ Release Form OK? .................................. else → dev fix
4b  Generate RR number ................ RR Team   · Azure DevOps    → In Progress
5   Create RR document ................ Dev/PDM   · Offline         → In Progress
6   ◆ Document Review? .................................. else → alter document
6b  Approve document .................. RR Team   · Azure DevOps    → In Progress
7   Trigger Pipeline .................. RR Team   · Azure DevOps    → In Progress
8   Ping Privacy Teams ................ RR Team   · MS Teams        → In Progress
9   ◆ Privacy Approved? ................................. else → reject & bounce
10  Handover to TOPs .................. RR Team   · Azure DevOps    → TOPs In Progress
11  ◆ TOPs Evaluation? .................................. else → pipeline comment
12  TOPs issue BCR code ............... TOPs      ·                 → TOPs In Progress
13  Handover back to RR team .......... TOPs      ·                 → Deployed
13-i   Handover Routing ............... RR Mgr    ·                 → Deployed
13-ii  Pipeline Route Verification .... RR Team   · DataKatalogam   → Datakat In Progress
13a Data Entry (1) — entity linking ... DataEngr  · DataKatalogam   → Datakat Engineer
13b Data Entry (2) — data dictionary .. PDM       · DataKatalogam   → Datakat PDM
13c Data Entry — validation ........... RR Team   · DataKatalogam   → Datakat Validation (RR)
14  Close Task Submission ............. RR Team   · Azure DevOps    → Done
```

### 3.1 The four gates

Every gate's failure path returns to the **Developer**, never to the preceding reviewer:

| Gate | Owner | On failure |
|---|---|---|
| 4. Release Form OK? | RR Team | Comment & request dev fix |
| 6. Document Review? | RR Team | Ask dev to alter document |
| 9. Privacy Approved? | Privacy | Reject, comment & bounce to dev |
| 11. TOPs Evaluation? | TOPs | Add pipeline comment → dev team |

### 3.2 Business rules stated on the diagram

- **Step 5:** any delay sets status to `on hold`; **a delay beyond one month restarts the entire process.**
- **Step 12:** the BCR code is unique per RR and **cannot be reused**.
- **Step 13:** TOPs move status to `Deployed` **only after the actual deployment occurs**, not on approval.

### 3.3 Status vocabulary

```
New → In Progress → [On Hold] → TOPs In Progress → Deployed
    → Datakat In Progress → Datakat Engineer → Datakat PDM
    → Datakat Validation (RR) → Done
```

Nine states plus `On Hold`. Note that `Deployed` is **not** terminal — four DataKatalogam states follow it.

---

## 4. Step 2 — RR Task work items (31 fields, 11 sections)

| Section | Fields |
|---|---|
| **Core task setup** | Work Item Type (`Release Task`); Task Type (Minor / Bug Fix / Normal); Title; Area Path; Iteration (2-week sprint) |
| **Linked IDs** | User Story ID; Task ID (auto); ARB Number (from DataKatalogam) |
| **Business use cases** | Business Use Case(s) — multiplicity `1..*` |
| **Team details** | Developer Name, Lead Name, PDM Name — each `1..2` |
| **Deployment type** | Automated / Hybrid / Manual; Reasoning **required** for Hybrid or Manual |
| **Related work items** | User Stories Link (parent); Developer Task Link (child of parent) |
| **Parent RR info** | Parent Release Number; Parent Business Use Case — *not needed for Normal RR* |
| **Regularised case** | Regularised Case (Y/N); Regularised by TOPs (Non- / Semi- / Regularised) |
| **Business information** | Business Vertical; Platform — both with "Other" |
| **Delivery details** | ETA; ETA Change Reason (if changed); Est. Dev Effort; Est. Release Effort; Actual Dev Effort; Actual Release Effort (both post-deployment) |
| **Efforts** | Original Estimate; Remaining; Completed |

**RR type definitions**, as given on the form:
- **Normal RR** — new functionality; creates a *fresh* use case and requires its own ARB.
- **Minor RR** — logic updates, nothing new; links a *parent* use case and release number.
- **Bug Fix** — code-related issue on an existing platform; links a parent.

---

## 5. Step 5 — RR document checklist (56 items)

Required-item counts by release type:

| Type | Required items |
|---|---|
| Normal RR | **44** |
| Minor RR | **18** |
| Bug Fix | **13** |

### 5.1 The six universal items

Required for **all three** release types — the irreducible core of any release document:

| # | Item | Note |
|---|---|---|
| 3 | Business Benefits | 200+ characters excluding spaces |
| 29 | Impact Analysis | For iDAP, SOP & team must be named |
| 32 | Execution Steps | Automated vs. manual steps differ |
| 35 | Sanity Steps | Sequential detail |
| 36 | Roll Back Steps | If rollback required |
| 38 | Infosec Approval | Attach PII/Infosec approval mail |

### 5.2 Normal-RR-only weight

The 26 items unique to Normal RR are almost entirely **data-platform evidence**: source/destination paths, KAFKA topics, ES indexes, job mapping, data dictionary, table samples, data frequency, retention period, ARB detail, reference data, business end users, dashboards, reconciliation logs, AD group info, Ranger policies, queue analysis (Grafana/WVM), Dr. Elephant / Sparklint tuning screenshots, and Airflow screenshots.

This is why Normal RR is the expensive path — 44 items, most requiring an attachment or screenshot from a different tool.

### 5.3 Type-specific items

- **Minor RR adds:** Feature/User Story/Task, Business Approval, Technical Enhancement Detail, Business/System Impact, Dev Test Screenshot (WXM / Dr Elephant / Sparklint / Airflow), Parent Business Use Case Name, Parent RR Number.
- **Bug Fix adds:** Bug/Task, Problem Statement, RCA (200+ chars), Technical Fix Detail, Impacted Table, Parent Business Use Case Name, Parent RR Number.

### 5.4 Conditional rules worth encoding

| Item | Rule |
|---|---|
| 14 Source Approval | JIBDL source → NA; other → attach approval |
| 15 Connectivity Info | JIBDL source → NA; other → attach TOPS confirmation |
| 22 Retention Period | If > 1 year, **attach the approval mail** |
| 27 Dashboards | Attach screenshot, else explicitly "NA" |
| 44 Airflow SS | Automated deployment only |
| 4 List of KPIs | If none, must explicitly say "NA" |

The recurring "if not applicable, write NA" pattern means these are **not optional** — they are mandatory fields with an explicit null value. Worth preserving in any validation logic.

---

## 6. Mapping to the portal — where the models agree and diverge

### 6.1 Agreements

- **Three RR types** (`normal` / `minor` / `bug-fix`) match exactly, including the parent-linkage rule — the portal hides the secondary identifier (ARB Number / Use Case Number) for Minor and Bug Fix, matching "not needed for Normal RR" inverted correctly.
- **`1..2` team multiplicity** — `RRDashboardPage` enforces min 1 / max 2 per team panel, matching fields 10–12.
- **Regularised handling** — `rrs.regularised_by_tops` and `STAGES_TOPS_REGULATED` implement work-item fields 19–20 and the diagram's green "Regularised" flow.
- **RR Form tabs** (Task Details · Use Cases · Deployment · Related Work · Business Info · Delivery · Efforts) map cleanly onto the 11 work-item sections.

### 6.2 Divergence 1 — the approval order is inverted

**This is the significant one.**

The process map orders the gates: **RR Team (step 6) → Privacy (step 9) → TOPs (step 11)**. The RR Team reviews and approves the document *first*, and only then pings Privacy at step 8.

The portal orders them the other way. `server/routes/rrs.ts:32`:

```ts
const DEFAULT_STAGES = ["privacy", "rr-team", "tops"];
```

`initStages` sets `seq 0` to `reviewing`, so **every new RR opens with Privacy as the active stage** — before the RR Team has looked at the document. `SOLUTIONS_DESIGN.md` §8.2 documents this as `Privacy → RR Team → TOPs` throughout, so the code and the design doc agree with each other and both disagree with the business process.

Either the process map is out of date, or the portal has the first two stages backwards. Worth confirming with the release team before more logic is built on the current ordering — the fix is a one-line array reorder now, and a data migration later.

### 6.3 Divergence 2 — the post-deployment phase is unmodelled

Steps **13-i through 14** are an entire sub-workflow: handover routing, pipeline route verification, then three sequential DataKatalogam data-entry stages (engineer → PDM → RR team validation), then close.

The portal's stage model has exactly three stages and ends at TOPs approval. It has no representation of:

- `Datakat In Progress`, `Datakat Engineer`, `Datakat PDM`, `Datakat Validation (RR)` — four real statuses
- The **DataEngineer** actor (step 13a) — not one of the portal's seven roles
- The fact that `Deployed` is not terminal

`ReleasePipelinePage` shows a Deployment column, but nothing tracks entity linking or the data dictionary. In the portal, TOPs approval effectively ends the flow; in reality it's roughly two-thirds of the way through.

### 6.4 Divergence 3 — status vocabularies don't overlap

| | Values |
|---|---|
| **Process** | New, In Progress, On Hold, TOPs In Progress, Deployed, Datakat ×4, Done |
| **Portal `rrs.status`** | Unassigned, Pending, In Progress, Completed, Rejected |
| **Portal stage status** | pending, reviewing, approved, revise |

Only `In Progress` appears in both. The portal models status as *(overall status) × (per-stage status)*, which is arguably cleaner, but nothing maps portal state back to the Azure DevOps status field the rest of the organisation reads.

### 6.5 Divergence 4 — unimplemented business rules

| Rule | Status in portal |
|---|---|
| Delay > 1 month restarts the process | Not implemented; no `On Hold` status exists |
| BCR code unique, never reused | `tops_deployment_info.cr_number` is free text — no uniqueness constraint |
| `Deployed` only after actual deployment | No distinction between "TOPs approved" and "deployed" |
| Deployment Type Reasoning required for Hybrid/Manual | Conditional requirement not enforced server-side |
| ETA Change Reason required if ETA changes | Not enforced; `PATCH /rrs/:id` accepts an ETA change with no reason |

### 6.6 Role coverage

| Process lane | Portal role |
|---|---|
| Developer / PDM | `developer` + `pdm` (split — an improvement) |
| Release Team Manager | `rr-manager` |
| Release Team | `rr-team` |
| Privacy Team | `privacy` |
| TOPS Team | `tops` |
| **DataEngineer** (step 13a) | **absent** |
| — | `admin` (portal-only, no process counterpart) |

---

## 7. What this suggests for the build

1. **Confirm the gate order** (§6.2) before anything else. It affects seeded data, notification fan-out, and every RR already in the warehouse.
2. **The checklist is a validation spec, not documentation.** 56 items with per-type applicability and explicit conditional rules (§5.4) is exactly what `rr-agent`'s `validate` endpoint should be scoring against — currently its checks are heuristic (PII terms, deployment automation) rather than driven by this table.
3. **Decide whether the post-deployment phase is in scope** (§6.3). If it is, the three-stage model needs to become a longer pipeline. If it isn't, say so explicitly in the non-goals — right now it's simply missing rather than deliberately excluded.
4. **The "NA" convention matters.** Fields that must say "NA" rather than being left blank are a validation rule the portal can enforce and the manual process can't — a concrete, cheap win over the status quo.

---

*Extracted from the published process map by rendering the SPA and reading its SVG text nodes and both reference modals. Code claims verified against `server/routes/rrs.ts`, `server/middleware/auth.ts`, and `src/app/components/sidebar/sidebarConfig.tsx` as read.*
