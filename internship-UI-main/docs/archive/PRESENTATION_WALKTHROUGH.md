# How to present the RR Portal

A speaking guide for the walkthrough: what to say, in what order, why each feature exists, what to click, and what to be honest about. Written 2026-10-29 from the state of `main` (`7eea9de`) and the live app deployed the same day. About 20 minutes plus questions.

## 0. The one-sentence story

> A release request used to travel through four tools and a Word document with nobody owning the whole journey. The RR Portal puts that journey in one place: one form, one document, three approval gates, one audit trail, and now a dashboard that shows where work is stuck.

Everything you say should hang off that sentence. If you get lost, come back to it.

## 1. Before you start (10 minutes)

| Check | How |
|---|---|
| Live app is up | Open `https://rr-portal-7474649871900080.aws.databricksapps.com`. If it says "App Not Available": `databricks apps start rr-portal` |
| You can log in as 5 roles | developer / dev123, rr-team / team123, privacy / priv123, tops / tops123, rr-manager / mgr123 (use two browser profiles or a private window to switch fast) |
| One demo RR is ready | A Normal RR whose form is already submitted **and approved by RR Team**, so the document is unlocked, with the document partly filled. Do not create it live; creating takes minutes. |
| Dashboard is open in a tab | The "RR Analytics v2" dashboard, on the Overview page |
| Local fallback | Backend (`server`, `npm run dev`) and `node_modules/.bin/vite` running on localhost, in case the live app is slow |

**Do not demo these (they are not finished):** My Approvals (empty for every user, parked), Super Admin page numbers, Release Pipeline and RR Status pages for the RR Manager (still partly hard-coded). If asked, say so plainly (section 7).

## 2. Opening: the problem (2 minutes)

Say:
- "Releasing a data pipeline change at Jio today spans Azure DevOps, DataKatalogam, MS Teams and an offline Word document. State lives in four places, so nobody can say where a release is stuck or why it was sent back."
- "I mapped the 14-step manual process (docs/RR_PROCESS_MAP.md), then built a portal that follows it: same steps, same gates, same roles."

Reasoning to give: we did not invent a new process. We copied the real one, so that adoption is a change of tool, not a change of habit.

## 3. The flow, end to end (this is the spine of the demo)

Draw or show this once, then walk it live:

```
Use Case + ARB (registry)  ->  RR Form  ->  RR Document  ->  RR Team review
        ->  Privacy review  ->  TOPs review  ->  Deployed  ->  5 follow-up steps  ->  Closed
```

Roles: Developer and PDM author. RR Manager assigns. RR Team, Privacy and TOPs are the three gates. Data Engineer owns one post-deployment step. Admin sees everything.

### Step 1: Use Case and ARB first (developer)
- **Show:** Identifiers -> Use Case, then ARB. Create or pick one.
- **Say:** "A use case and, for a Normal RR, an ARB must exist before the RR does. Their numbers come from a ledger in the database, so two people can never get the same number."
- **Why:** this was a real bug class: the old RR numbers were picked at random from 900 values a year and could collide. The ledger is atomic and per-year.
- **ARB belongs to one use case.** The RR Form only offers the ARBs of the chosen use case.

### Step 2: RR Form (developer)
- **Show:** Task Manager -> New RR. Tabs: Task Details, Use Cases, Deployment, Related Work, Business Info, Delivery, Efforts.
- **Say:** "These are the 31 fields of the Azure DevOps task, in tabs. Use case and ARB are dropdowns, never typed. Submit is blocked until they are linked."
- **Why:** typed identifiers drift. A dropdown from the registry cannot be wrong.

### Step 2b: RR Team approves the form first (rr-team)
- **Show:** log in as rr-team, open the submitted RR, review the form, approve it. (To show a send-back, flag a field and request a revision first.)
- **Say:** "The developer cannot start the document until the RR Team has accepted the form. This is the real 'Release Form OK?' gate (step 4)." If you log back in as the developer before this, the RR Document shows "Document locked". That is the feature, not a fault.
- **Why:** it stops people writing a long document for a task that was never accepted.

### Step 3: RR Document (developer, after the form is approved) <- the main thing changed this week
- **Show:** RR Document. Walk the tabs in order: Introduction, Data Paths, Table Information, Data Flow Diagram, Delivery Checklist, **Impact**, Execution Steps, **Infosec**, Test Results.
- **Say:** "This week I aligned the document with the Databricks release-note template." Then point out, in this order:
  1. Introduction: ingestion cluster size, job name (compulsory), pipeline name.
  2. Table Information: the Databricks PII tag with "verified by", retention, and the ARB block. **The ARB number, name, date, status, attendees, host and use case are read from the registry, not retyped.** Only cluster type and the approval mail are entered.
  3. Impact tab (new): impact mail, JDAP yes/no (team and SOP appear only if yes), systems impacted, downtime window.
  4. Infosec now sits before Test Results, as in the template.
- **Why each decision:**
  - *Read ARB from the registry:* one source of truth. We built the registry for exactly this; asking people to retype it would create two versions of the same fact.
  - *Conditional fields:* "verified by" only appears when the tag is Yes, the SOP only when JDAP is Yes. Fewer fields on screen, and required rules that match the situation.
  - *Retention is one constant (7 days):* the template says 7, the portal said 1 year. It is one line to change, so the in-charge's answer costs nothing.
  - *Hidden, not deleted:* four fields the template drops (Reconciliation Logs, Ranger Policies, Dr. Elephant, Airflow screenshot) are hidden; their stored values stay.
  - *New keys when columns change:* a table whose columns changed gets a new key, so old RRs keep their data and a later save can never silently drop it. This is a data-safety rule, and I tested it against the live database.

### Step 4: Privacy sees PII before it reaches them (privacy)
- **Show:** log in as privacy, open the RR, Infosec tab.
- **Say:** "Privacy used to be 'ping them on Teams'. Now they get a checklist built from what the author saved: an automatic PII scan of the data dictionary and samples, whether the Infosec approval mail is attached, the retention rule, and the Databricks PII tag. If the tag says No but the dictionary has PII-flagged columns, it is flagged."
- **Why:** the gate exists to confirm no PII exposure, so give the gate the evidence instead of making them hunt for it.

### Step 5: PII is masked on save (the safety feature)
- **Say:** "Sample values are masked on the server before they reach the database, by column name and by value pattern. The author is told what was masked. An override needs the words 'Not PII:' and a reason. I checked this live: 14 of 14 checks pass, and the original value appears nowhere in storage."
- **Why:** documents with real customer data should never be sitting in a table. Masking on save, on the server, cannot be bypassed from the browser.

### Step 6: Approvals, flags and send-back (RR Team -> Privacy -> TOPs)
- **Show:** RR Team opens the document in review mode, flags a field with a comment, sends back. Switch to the developer: the revision appears.
- **Say:** "Three gates, in the order the real process has them: RR Team, Privacy, TOPs. A reviewer does not write 'please fix section 3'. They flag the exact field and comment on it. That flag is saved with the stage change."
- **Why it matters later:** those saved flags are the reason data for the analytics (section 5). That is the hook into the dashboard.

### Step 7: Deployment and follow-up (TOPs, Data Engineer, RR Team)
- **Show:** Deployments page.
- **Say:** "Deployed is not the end. TOPs marks it deployed, then five follow-up steps run, each owned by one role: pipeline verification, entity linking, data dictionary, validation, close."
- **Why:** the manual process had four DataKatalogam states after "Deployed", and they were the ones nobody tracked.

### Step 8: The AI assistant (rr-agent)
- **Show:** Generate Summary, and Draft with AI, on the form.
- **Say:** "It drafts from the RR's own data and a reviewer can accept or edit each section. Its progress is saved in the database, so it survives a restart."
- **Be honest:** it runs on Databricks and was verified live earlier; some of its production hardening is still open (section 7).

## 4. Reasoning behind the technology (answer these before they ask)

| Choice | One-line reason |
|---|---|
| Lakebase (managed Postgres) for the app | Forms need sub-second saves and transactions; an analytics store is the wrong tool for that. |
| Databricks Apps for hosting | Same platform as the data, so no second place to deploy and secure. |
| Bronze, Silver, Gold on top of the app database | The portal records what happened; the medallion turns that into answers about speed and quality. The app never reads it. |
| Server-side masking and ownership checks | Never trust the browser for anything that protects data. |
| Role-based sidebar and stage permissions | Each role sees only the work that is theirs; permissions are enforced on the server, not just hidden in the UI. |

## 5. The dashboards (4 minutes) and how they connect to the portal

- **Show:** the Databricks AI/BI dashboard "RR Analytics v2", page by page: Overview, Teams and queues, Quality, After deployment, RR detail.
- **Say first, always:** "This is **demo data**: 228 generated RRs over 12 months, flagged so they can be removed in one statement. The real portal data is a handful of test RRs. The numbers prove the pipeline works, not the business."
- **Say:** "Every portal action is already a row in the database. A change-data feed copies it into Bronze, Silver cleans it, Gold computes the measures. So nothing is entered twice."
- **Insights to point at** (pick two per page, do not read the whole page):
  - Overview: how many RRs are in flight, overdue, at risk; approval time trend.
  - Teams and queues: which team has work waiting and for how many days; who is overloaded.
  - Quality: first-time approval rate and rework by team; ETA slippage with the reason given.
  - After deployment: which follow-up step is slowest.
- **What is coming next** (from your own notes, say it as a plan, not as done): awaiting approval by stage, major bug fixes over deadline, delay reasons, drill-down from the overview totals, per-team first-and-pending counts, how close each RR is to its planned deployment date, overdue by team, and global filters for RR status and owner.
- **The link back to the portal:** "Because reviewers flag specific fields, the next phase counts send-backs by template section, for example Table Information versus Impact. That tells the team which part of the template people get wrong, so the template or the training can be fixed."

## 6. Suggested time plan (20 minutes)

| Min | Part |
|---|---|
| 0-2 | Problem and one-sentence story |
| 2-4 | Flow diagram, roles |
| 4-6 | Use case, ARB, RR Form |
| 6-11 | RR Document (the new work), Privacy checklist, masking |
| 11-14 | Review, flag, send-back, deployment |
| 14-18 | Dashboards, with the demo-data warning first |
| 18-20 | What is done, what is next, questions |

## 7. Be honest about the limits (say these yourself)

Presenting the gaps before someone finds them is stronger than being caught.

- **Dashboard data is generated.** The portal has a few real test RRs. Real volume is needed to trust any trend.
- **My Approvals is not wired.** It reads tables that nothing writes yet; the design (feed it from real RR activity) is agreed and parked.
- **Some admin and manager pages still show placeholder numbers** (Super Admin, Release Pipeline, RR Status).
- **Login screen shows the demo credentials as buttons.** This is a known security item (C-5) to remove before real users.
- **CI deploys are broken** because the Databricks token stored in GitHub is invalid. The latest code was deployed by hand on 29 Oct. One secret to replace.
- **Free Edition limits:** no single sign-on, so users are portal logins, not Databricks identities.
- **Retention is set to 7 days** from the template; the in-charge should confirm it.

## 8. Questions you will probably get

| Question | Answer |
|---|---|
| "Is this using real data?" | The portal, yes for test RRs. The dashboard is demo data, flagged and removable. |
| "Why not just use Azure DevOps?" | It tracks the task, not the document, the privacy evidence, or the follow-up steps. The portal links all of them to one RR. |
| "What stops a developer approving their own RR?" | Stage permissions are enforced on the server by role. Known gap: the My Approvals inbox is not wired yet. |
| "Can a reviewer see who changed what?" | Every stage change is stored with its time and the reviewer's flags and comments. |
| "What happens to old RRs when you change the template?" | Nothing. New fields are added, old values stay, and changed tables use a new key. |
| "How do you know the masking works?" | A live script, 14 checks, creates a test RR, saves PII, and confirms the original is nowhere in storage. |
| "What is next?" | Send-back reasons by template section in the dashboard, then Minor RR and Bug Fix aligned the same way, then My Approvals. |
| "Why a 7-day retention rule?" | It is what the Databricks template says; the old 1 year was the portal's own choice. One constant, so it is a one-line change if the answer differs. |

## 9. Closing (1 minute)

Say: "One RR, one document, three gates with evidence in front of them, and a dashboard fed from the same data. What I want from you today: confirm the retention rule, confirm which dashboard insights matter most, and tell me whether I may use anonymised real RRs to replace the demo data."

## 10. The demo RR: one concrete use case, step by step

Use one story from start to finish so the audience follows a single change instead of a list of screens. The values below are an invented example; swap in your own if you prefer. Numbers in brackets match the flow diagram (steps 1 to 14).

**The story (say this once, at the start):**
"A business team wants a **daily recharge summary** for prepaid customers: how many recharges and how much revenue per circle, per day. Today they get it from a manual query. The data team will build a Databricks job that loads the recharge events, aggregates them daily, and writes a summary table. That change needs a release request."

### Before the demo
Log in as each role once so the sessions are ready. The RR in the demo should be created fresh in front of the audience only up to the form submit; keep the approved, filled RR ready as a second one for the later steps.

### Act 1: Developer sets up the identifiers [steps 1 and 2]
| Where | Enter |
|---|---|
| Identifiers, Use Case | Title: `Daily recharge summary for prepaid customers`. Description: `Daily count and value of recharges per circle for business reporting.` Acceptance criteria: `Table refreshed by 06:00 daily; totals match the billing system within 0.5%.` Business vertical: `Retail`. Platform: `Databricks`. Priority: `High`. PDM owner and team: use a name that has a login |
| Identifiers, ARB | Name: `Recharge summary architecture review`. Pick the use case above. Host and development lead from the lists. Platform `Databricks`. Schedule date: a past or near date. Attendees: two or three names. Status: `Approved` |

Say: "Numbers like UC-2026-001 and ARB-2026-001 come from the database ledger. Nobody types them."

### Act 2: Developer fills and submits the RR Form [steps 3 and 4]
| Field | Enter |
|---|---|
| Title | `Daily recharge summary job` |
| Area path / Iteration | `Data\Recharge` / `Sprint 24` |
| Use Case and ARB | Pick the two you just created from the dropdowns |
| Use case description (Use Cases tab) | `Business reporting of daily recharge volume and revenue per circle.` |
| Team | Developer, Lead and PDM, each with an email of the form `username@rrportal.demo` so they link to real logins |
| Deployment type | `Automated` (if you pick Hybrid or Manual the form asks for reasoning, which is a good thing to show once) |
| Business vertical / Platform | `Retail` / `Databricks` |
| ETA | A date two weeks out |

Click **Submit to RR Team**. Say: "The RR just got its number. The server refuses the submit if anything above is missing, and lists what." Show the number in Task Manager under In Progress.

### Act 3: RR Team reviews the form [step 5]
Log in as `rr-team`. Open the RR.
1. First, **request a revision** and flag one field, for example the ETA with the comment `ETA clashes with the month-end freeze, please move to the 5th`. Say: "A reviewer flags the exact field, and that comment is saved with the stage change."
2. Switch to the developer: show the revision, change the ETA, resubmit.
3. As `rr-team` again: **Approve**. Say: "Approving the form is what unlocks the document." Switch to the developer and open RR Document to show it is now editable (and, if you like, show the "Document locked" screen from before the approval on the first RR).

### Act 4: Developer writes the RR Document [step 6]
Open RR Document and go tab by tab, filling a little on each. Use these so the story stays consistent.

| Tab | Enter |
|---|---|
| Introduction | Brief: `Business needs a daily recharge summary per circle.` Ingestion cluster: `Medium`. KPI compute: `Serverless`. Job name: `daily_recharge_summary`. Pipeline name: `recharge_pipeline`. Components table: `Databricks Jobs, 15.4, Prod, Data team` |
| Data Paths | Source `Recharge events` to destination `Summary table`, format `Delta` |
| Table Information | Source table, final table `daily_recharge_summary`, job mapping. **Data dictionary:** `msisdn, string, no, customer phone number, Yes` and `recharge_amount, decimal, no, recharge value, No`. **PII tag: Yes, verified by** a name. Retention: `More than 7 days? Yes` (then the retention approval mail field appears). The ARB block shows the registry values; choose ARB cluster type `Serverless` and attach an approval mail |
| Data Flow Diagram | Upload any PNG |
| Delivery Checklist | End users: `Retail reporting team` |
| Impact | Impact mail attached. JDAP: `No`. ISO systems impacted: `None`. Downtime: `None` |
| Execution Steps | A line or two in Pre-execution, Execution and Rollback |
| Infosec | Sample data with a deliberately realistic value in a PII column, for example column `msisdn`, value `9876543210`. Attach the Infosec mail |
| Test Results | Overview screenshot attached. Dev test statistics: one row |

Click **Save**. Say: "I typed a real-looking phone number into the sample data. Watch what the portal did." Show that the saved value is masked and that the author is told what was masked. Say: "Masking happens on the server, before it reaches the database."

### Act 5: Privacy review [step 7]
Log in as `privacy`. Open the RR, Infosec tab. Point at: the PII scan, the Infosec mail present, the retention row, and the **Databricks PII tag** row (applied, verified by name). Optionally flip the tag to `No` on another RR to show it flagged when the dictionary has a PII column. **Approve.**

### Act 6: TOPs review and deployment [steps 8 and 9]
Log in as `tops`. Fill the TOPs deployment details the page asks for, **Approve**, then open **Deployments** and **mark it deployed**. Say: "Deployed is not the end."

### Act 7: Follow-up steps [steps 10 to 14]
On the Deployments page, step through the five follow-up stages as each owning role: pipeline verification (RR Team), entity linking (Data Engineer), data dictionary (PDM), validation (RR Team), close (RR Team). You do not need to do all five live; do the first, show who owns the next, and say the rest follow the same pattern.

### Act 8: The dashboard [closing]
"Everything you just saw wrote rows: the use case, the stage changes, the reviewer flags, the deployment. They flow to Bronze, Silver and Gold, and this dashboard is built on Gold. The numbers on it are demo data, so I will show you what each page can answer rather than claim the figures." Then the two insights per page from section 5.

### If something goes wrong live
| Symptom | Fix |
|---|---|
| "App Not Available" | `databricks apps start rr-portal`, wait a minute |
| Document locked | RR Team has not approved the form yet. That is expected; approve it |
| RR not visible to rr-team | Log in as rr-manager and use Assign on the RR Status page |
| Submit refused | The message lists the missing fields; fill them |
| Anything unclear | Switch to the local copy on localhost and carry on |
