# RR Portal: live demo script and speech

Written for: you, presenting the portal live to a panel (mentors and teammates who know the release process but have not seen this tool). About 25 minutes.

Each stage has the same three parts: what you **do** on screen, what you **say** (plain words), and **how it works** (only if someone asks).

## Before you start (5 minutes)

- Open the deployed site: https://rr-portal-7474649871900080.aws.databricksapps.com
- Use one browser window per role so you do not log in and out. Roles and logins:
  - Developer: `developer` / `dev123`
  - RR Team: `rr-team` / `team123`
  - Privacy: `privacy` / `priv123`
  - TOPs: `tops` / `tops123`
  - Data Engineer: `data-engineer` / `data123`
  - PDM: `pdm` / `pdm123`
  - RR Manager: `rr-manager` / `mgr123`
- Run the whole thing once the day before. The AI steps take 20 to 30 seconds. Say so out loud while waiting.
- Have this small file ready to attach (any short PDF or `.txt` named `infosec-approval-mail.txt`).

## The sample release (use these exact values)

| Item | Value |
|---|---|
| Use case (new) | Retail customer churn scoring |
| ARB (new) | Churn score pipeline design |
| Area path | RetailAnalytics\ChurnScoring |
| Iteration | Sprint 25 |
| Developer, lead, PDM email | your own email, one in each box |
| Source table | `customers_dim` (not JIBDL, so it needs a source approval) |

The brief you paste into the assistant:

```
Add a daily Databricks job that loads customer churn scores into the analytics table so the retention team can target at-risk customers. Feature FT-1042, user story US-3310. Retail, backend platform, automated deployment. Target release 2027-02-15. About 24 hours dev and 8 hours release work.
```

---

## 0. Opening (1 minute)

**Say:** "Today a release request goes through four different tools. The use case and ARB live in one system, the task in another, the document in Word, and the privacy check happens in a chat. Nobody can see the whole picture, so requests get stuck and nobody knows where. This portal puts the whole journey in one place, with an AI assistant that helps the developer fill it in and a clear trail of who approved what."

**How it works:** one web app for all roles. React front end, a Node API, and a managed Postgres database (Lakebase). It runs as a Databricks App. The AI is a separate Python service.

---

## 1. Developer creates the RR with the assistant (6 minutes)

**Do (as developer):**
1. RR Dashboard → **Create New RR**. Then sidebar → **RR Assistant**.
2. Point at the **Link your use case and ARB** card. Open the Use case list, then choose **+ Create a new use case…**, type `Retail customer churn scoring`, click **Create…**, then **Yes, create and link**.
3. Do the same for the ARB: `Churn score pipeline design`. The card folds into "✓ Linked UC-… · ARB-…".
4. The **Team and setup** card appears. Fill in the area path, the iteration and one email each for developer, lead and PDM. Click **Save**.
5. The assistant posts what is still needed. Now paste the brief above and press Enter. Wait about 25 seconds. Five cards appear: Task details, Identifiers, Business use case, Deployment, Delivery.
6. On the Delivery card, point out the ETA is 2027-02-15, the date you typed. On Identifiers, open the use case and ARB lists.
7. **Accept** each card, then **Apply all accepted to RR**.
8. Source approval: type `the job reads from customers_dim` and answer the justification question. Click **Fill**. Open **Approvals → Source Approval** to show the request is there.
9. Click the paperclip, attach the sample file. Open the side rail **Files** tab later to show it.
10. Open **RR Form**. Show every field is filled. Click **Submit to RR Team**. A green line says the RR now has its number (for example RR-2026-014) and is waiting for review.

**Say:** "The assistant never makes up the use case, the ARB or any ID. It only suggests, and I accept each card before anything is saved. If I change my mind I can discard the draft, or undo what it applied. The source approval is raised from the chat and attached to this RR, so the reviewer will find it in the document."

**How it works:**
- The assistant is an AI agent (a Llama 3.3 70B model on Databricks) that is steered by the process map. Its replies are checked by code before saving: IDs must appear in what I typed, ARBs must exist in the registry, dates must be in the future.
- The cards are drafted one section at a time and the agent waits for my review. The draft is saved per RR, so leaving the page does not lose it.
- Files are stored in the database against the RR, so reviewers can open them later.

---

## 2. RR Team reviews and flags (4 minutes)

**Do (as rr-team):**
1. Sidebar → **RR Status**. Find the new RR and open it.
2. Click **Validate with AI** at the top of the RR Form. Show the grey "not provided" items and the amber missing ones. Close it.
3. Use the small flag icon next to **ETA** and write: `This date falls in the quarter-end freeze. Move it to after 1 March.` Flag the **Use case** too: `Add the business benefit in one line.`
4. Click **Submit Review**. Show that **Approve** is greyed out while fields are flagged. Click **Request Revision**.

**Say:** "The reviewer can flag exact fields with a reason. They can't approve while flags are open, so a comment can't be ignored. The AI check is a second pair of eyes: it points at missing or thin fields, but the human decides."

**How it works:** each flag is saved with a snapshot of the field's value at that moment. The server only moves the RR to the next stage in the allowed order, and only for the right role.

---

## 3. Developer revises (3 minutes)

**Do (as developer):**
1. Click the bell. Open **RR-2026-… requires revision**, then **Click to go to the flagged field**. The page opens on the ETA with the comment beside it.
2. Show you cannot reply "changed" until the field really differs. Change the ETA to `2027-03-10` and click **Save**. Then change the use case text. Add a short reply.
3. Click the **Revisions** button in the footer, then **Submit for Review**.

**Say:** "The developer is taken straight to the field that was flagged. The portal checks the value actually changed before the reply is allowed, so 'done' always means done."

**How it works:** a "snapshot" taken at flag time is compared with the current value. The notification carries the field name, so the click opens the right place.

---

## 4. RR Team approves (2 minutes)

**Do (as rr-team):**
1. Open the RR again. A panel at the top shows the **earlier flags beside the developer's reply and the current value**.
2. Nothing is flagged on this fresh visit, so **Approve** is available. Click **Submit Review → Approve**.

**Say:** "The reviewer sees what they asked for, what the developer answered and what the value is now, in one place. No hunting through emails."

---

## 5. Privacy reviews and flags (3 minutes)

**Do:**
1. As **developer**: open **RR Document**. Fill only these so the demo stays short: Business Benefits (a sentence), Source Information (it shows the source table and the approval from step 1 automatically), Infosec approval mail (attach your sample file), and leave **Databricks tag applied for PII / SPI** as "No".
2. As **privacy**: open **RR Status**, open the RR, go to the **RR Document**. Flag **Databricks tag applied for PII / SPI columns**: `customer_id looks like PII. Confirm it is tagged.` Click **Submit Review → Request Revision**.
3. As **developer**: follow the bell. Set the tag to **Yes** and fill **Tag verified by**. Save, then **Submit for Review**.
4. As **privacy**: reopen the RR (the earlier flag and the reply show in the panel at the top). **Submit Review → Approve**.

**Say:** "Privacy only has to answer one question: is personal data exposed? The document shows exactly what they need: the tag, who verified it, the sample data and the Infosec mail."

**How it works:** the document fields follow the official release-note template. Some values (source owner, approval status, ARB details) are pulled automatically from other parts of the portal so the developer does not type them twice.

---

## 6. TOPs reviews, final revision, approval (3 minutes)

**Do:**
1. As **tops**: open the RR. Show the **deployment details** boxes (CR number, executor, presentation date, planned deployment) are visible before approving. Fill them in: CR number `CR-2027-0042`.
2. Flag **Rollback Steps**: `Add what happens to the scores table if the job fails.` **Request Revision**.
3. As **developer**: update the rollback steps, **Submit for Review**.
4. As **tops**: **Approve**.

**Say:** "TOPs is the last gate. A CR number can't be reused on another RR, and they see the deployment plan before they approve. Once TOPs approves, all three gates are done and the RR is ready to deploy."

**How it works:** the CR number is stored with a rule that rejects a number already used on a different RR.

---

## 7. Deployment and after (3 minutes)

**Do:**
1. As **tops**: sidebar → **Deployments**. Click **Mark deployed** on the RR.
2. Show the five follow-up steps and who owns each. Complete them in turn, logging in as each role: **rr-team** (pipeline route verification), **data-engineer** (entity linking), **pdm** (data dictionary), **rr-team** (validation), **rr-team** (close).
3. Back on the **RR Dashboard**, show the Flow: every stage is green.

**Say:** "Approved is not the end. After deployment there are five follow-up steps with different owners, and the portal makes the next owner visible instead of leaving it to email. When the last step is closed, the RR is done and the whole history is in one place."

**How it works:** "Deployed" is only set after TOPs confirms it really went live, as the process says. Each step unlocks the next and only the owning role can complete it.

---

## 8. The manager's view and closing (2 minutes)

**Do:** log in as **rr-manager**. Open **Release Pipeline** (live counts), then **Analytics**.

**Say:** "The manager doesn't need to open every RR. The pipeline view shows where things are, and the analytics page shows what is late, what is at risk and which queues are slow. The manager sees three pages of the dashboard, while the super admin sees all of them. That is done by giving each role its own dashboard, so nothing is hidden by the browser."

**Close:** "To sum up: one place for the whole journey, an assistant that saves typing but never invents numbers, reviewers who can point at the exact field, and a clear record of every decision. It runs on Databricks, so the data stays in the company's platform."

---

## If something goes wrong

| Problem | What to say or do |
|---|---|
| AI step takes long | "It reads the whole brief, about 25 seconds." Keep talking. |
| Dashboard looks blank | "Open in Databricks" link above it always works. |
| Draft shows no cards after 40 seconds | Press Ctrl+F5, then send the brief again. |
| A reviewer can't see the RR | Drafts are hidden from reviewers until submitted. Submit first. |
| Wrong role logged in | Use a separate window per role. |

## Questions you might get

- **Does the AI approve anything?** No. It suggests and checks. Humans accept, flag and approve.
- **Who can see an RR?** Only the people on it and the reviewers. The database enforces this per row, not just the screen.
- **Where is the data?** In a Databricks-managed Postgres database. Analytics are built from a copy in the lakehouse.
- **What is not done yet?** Single sign-on (the free tier does not allow it), and the RR Document is filled by hand, since the AI only drafts the RR Form.
