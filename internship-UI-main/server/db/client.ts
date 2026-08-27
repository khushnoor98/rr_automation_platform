import * as pw from "../lib/password.ts";

const HOST    = (process.env.DATABRICKS_HOST ?? "").replace(/^https?:\/\//, "");
const TOKEN   = process.env.DATABRICKS_TOKEN ?? "";
// Extract warehouse ID from the path: /sql/1.0/warehouses/<id>
const WH_ID   = (process.env.DATABRICKS_SQL_PATH ?? "").split("/").pop() ?? "";
const SCHEMA  = process.env.DATABRICKS_SCHEMA ?? "rr_portal";

const NUMERIC = new Set(["INT", "BIGINT", "LONG", "FLOAT", "DOUBLE", "SHORT", "TINYINT", "DECIMAL"]);

// ── REST SQL Statements API ───────────────────────────────────────────────────

interface ColMeta { name: string; type_name: string }

interface StatementResult {
  statement_id?: string;
  status: { state: string; error?: { message: string } };
  manifest?: { schema?: { columns: ColMeta[] } };
  result?: { data_array?: (string | null)[][] };
}

async function runStatement(
  statement: string,
  parameters: { name: string; value: string; type: string }[] = [],
  schema?: string
): Promise<StatementResult> {
  const body: Record<string, unknown> = {
    warehouse_id: WH_ID,
    statement,
    wait_timeout: "50s",
    on_wait_timeout: "CONTINUE",
  };
  if (schema)              body.schema = schema;
  if (parameters.length)   body.parameters = parameters;

  const res = await fetch(`https://${HOST}/api/2.0/sql/statements`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => String(res.status));
    throw new Error(`Databricks SQL HTTP ${res.status}: ${text}`);
  }

  const data: StatementResult = await res.json();

  if (data.status.state === "FAILED") {
    throw new Error(data.status.error?.message ?? "SQL execution failed");
  }
  // Poll if not done within wait_timeout
  if (data.status.state === "RUNNING" || data.status.state === "PENDING") {
    return pollStatement(data.statement_id!);
  }
  return data;
}

async function pollStatement(id: string): Promise<StatementResult> {
  for (;;) {
    await new Promise(r => setTimeout(r, 500));
    const res = await fetch(`https://${HOST}/api/2.0/sql/statements/${id}`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    const data: StatementResult = await res.json();
    const { state } = data.status;
    if (state === "SUCCEEDED") return data;
    if (state === "FAILED" || state === "CANCELED") {
      throw new Error(data.status.error?.message ?? `Statement ${state}`);
    }
  }
}

// Convert ? positional params to :p0, :p1, … REST-API named params.
// null values become literal SQL NULL (REST API has no null param type).
function buildParams(sql: string, vals: (string | number | boolean | null)[]) {
  const parameters: { name: string; value: string; type: string }[] = [];
  let i = 0;
  const statement = sql.replace(/\?/g, () => {
    const v = vals[i++];
    if (v === null) return "NULL";
    const name = `p${parameters.length}`;
    parameters.push({ name, value: String(v), type: typeof v === "number" ? "LONG" : "STRING" });
    return `:${name}`;
  });
  return { statement, parameters };
}

function toRow(row: (string | null)[], cols: ColMeta[]): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (let i = 0; i < cols.length; i++) {
    const v = row[i];
    obj[cols[i].name] = v === null ? null : NUMERIC.has(cols[i].type_name) ? Number(v) : v;
  }
  return obj;
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function query<T = Record<string, unknown>>(
  sql: string,
  params: (string | number | boolean | null)[] = []
): Promise<T[]> {
  const { statement, parameters } = buildParams(sql, params);
  const data = await runStatement(statement, parameters, SCHEMA);
  const cols  = data.manifest?.schema?.columns ?? [];
  const rows  = data.result?.data_array ?? [];
  return rows.map(r => toRow(r, cols)) as T[];
}

// ── Schema initialisation ─────────────────────────────────────────────────────

export async function initSchema() {
  // Create database — run without schema context so it doesn't fail on first boot
  await runStatement(`CREATE DATABASE IF NOT EXISTS ${SCHEMA}`);

  // Delta tables: no column DEFAULTs (requires opt-in feature flag).
  // All defaults are supplied explicitly in INSERT statements.
  const tables = [
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.users (
      id       STRING NOT NULL,
      username STRING NOT NULL,
      role     STRING NOT NULL,
      name     STRING NOT NULL,
      password STRING NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.rrs (
      id                  STRING NOT NULL,
      title               STRING NOT NULL,
      type                STRING NOT NULL,
      status              STRING NOT NULL,
      eta                 STRING,
      completion          INT,
      created_by          STRING,
      rr_team_member      STRING,
      last_edited_date    STRING,
      last_edited_by      STRING,
      created_date        STRING NOT NULL,
      regularised_by_tops INT,
      tops_reasoning      STRING,
      form_data           STRING,
      created_at          BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.rr_members (
      rr_id STRING NOT NULL, role STRING NOT NULL, email STRING NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.rr_approval_stages (
      rr_id STRING NOT NULL, stage_id STRING NOT NULL, status STRING NOT NULL,
      updated_at BIGINT, updated_by STRING, flags STRING, seq INT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.chat_messages (
      id STRING NOT NULL, rr_id STRING NOT NULL, stage_id STRING NOT NULL,
      from_role STRING NOT NULL, text STRING NOT NULL, timestamp STRING NOT NULL,
      created_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.tops_deployment_info (
      rr_id STRING NOT NULL, cr_number STRING, cr_executor STRING,
      cr_presentation_date STRING, planned_deployment STRING
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.saved_teams (
      id STRING NOT NULL, name STRING NOT NULL, owner_id STRING NOT NULL, created_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.saved_team_members (
      team_id STRING NOT NULL, role STRING NOT NULL, email STRING NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.source_approvals (
      rr_id STRING NOT NULL, approver STRING NOT NULL, status STRING, required INT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.approval_requests (
      id STRING NOT NULL, type STRING NOT NULL, rr_id STRING, owner_id STRING NOT NULL,
      data STRING, status STRING, created_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.arb_numbers (
      owner_id STRING NOT NULL, data STRING NOT NULL, updated_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.notifications (
      id          STRING NOT NULL,
      type        STRING NOT NULL,
      target_role STRING NOT NULL,
      title       STRING NOT NULL,
      description STRING NOT NULL,
      rr_id       STRING,
      read        INT,
      created_at  BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.owned_databases (
      id STRING NOT NULL, owner_id STRING NOT NULL, path STRING NOT NULL,
      description STRING, created_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.source_access_requests (
      id STRING NOT NULL, db_id STRING NOT NULL, requested_by STRING NOT NULL,
      rr_id STRING, rr_title STRING, justification STRING,
      status STRING NOT NULL, denial_reason STRING, submitted_date STRING, resolved_date STRING,
      created_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.impact_notifications (
      id STRING NOT NULL, owner_id STRING NOT NULL, team STRING NOT NULL,
      email STRING NOT NULL, rr_id STRING, rr_title STRING, impact_description STRING,
      notified_date STRING, status STRING NOT NULL, rejection_reason STRING, created_at BIGINT
    )`,
    `CREATE TABLE IF NOT EXISTS ${SCHEMA}.arb_meetings (
      id STRING NOT NULL, owner_id STRING NOT NULL, rr_id STRING, rr_title STRING,
      meeting_iso STRING, meeting_display_date STRING, meeting_time STRING, meeting_type STRING,
      attendees STRING, approved INT, rejected INT, rejection_reason STRING, agenda STRING,
      created_at BIGINT
    )`,
  ];

  for (const ddl of tables) await runStatement(ddl);
  console.log(`✓ Schema ${SCHEMA} ready`);
}

// ── Seed helpers ──────────────────────────────────────────────────────────────

export async function seedIfEmpty() {
  const rows = await query<{ c: number }>("SELECT COUNT(*) AS c FROM users");
  if (Number(rows[0]?.c) > 0) return;

  const USERS: [string, string, string, string, string][] = [
    ["u1", "developer", "developer",  "Alex Dev",      "dev123"],
    ["u2", "pdm",       "pdm",        "Priya PDM",     "pdm123"],
    ["u3", "rr-manager","rr-manager", "Morgan Mgr",    "mgr123"],
    ["u4", "rr-team",   "rr-team",    "Sam RR",        "team123"],
    ["u5", "privacy",   "privacy",    "Casey Privacy", "priv123"],
    ["u6", "tops",      "tops",       "Taylor TOPs",   "tops123"],
  ];

  for (const [id, username, role, name, plain] of USERS) {
    const hashed = await pw.hash(plain);
    await query(
      "INSERT INTO users (id, username, role, name, password) VALUES (?, ?, ?, ?, ?)",
      [id, username, role, name, hashed]
    );
  }

  console.log("✓ DB seeded with demo users (hashed passwords)");
}

export async function ensureAdminUser() {
  const rows = await query<{ c: number }>("SELECT COUNT(*) AS c FROM users WHERE username = 'admin'");
  if (Number(rows[0]?.c) > 0) return;
  const hashed = await pw.hash("admin123");
  await query(
    "INSERT INTO users (id, username, role, name, password) VALUES (?, ?, ?, ?, ?)",
    ["u7", "admin", "admin", "System Admin", hashed]
  );
  console.log("✓ Admin user added");
}

export async function ensureMyApprovalsSeeded() {
  const rows = await query<{ c: number }>("SELECT COUNT(*) AS c FROM owned_databases WHERE owner_id = 'u1'");
  if (Number(rows[0]?.c) > 0) return;

  const dbs: [string, string, string][] = [
    ["od-1", "hive.prod.marketing.campaign_events",  "Marketing campaign event stream — daily partitioned"],
    ["od-2", "hive.prod.analytics.user_sessions",    "User session attribution table — hourly ingestion"],
    ["od-3", "hive.prod.finance.cost_allocations",   "Finance cost allocation ledger — monthly snapshots"],
  ];
  for (const [id, path, desc] of dbs) {
    await query("INSERT INTO owned_databases (id, owner_id, path, description, created_at) VALUES (?, 'u1', ?, ?, unix_timestamp())", [id, path, desc]);
  }

  const reqs: [string, string, string, string, string, string, string, string | null, string | null][] = [
    ["sar-1", "od-1", "r.singh@company.com",  "RR-2024-101", "Airflow DAG refactor — batch jobs",     "Need access to campaign events for downstream aggregation in the batch DAG.",                                             "pending",  null,               null],
    ["sar-2", "od-1", "s.kumar@company.com",  "RR-2024-098", "Hive metastore cleanup — prod",         "Required to validate that cleanup scripts do not affect active campaign data.",                                         "pending",  null,               null],
    ["sar-3", "od-2", "m.chen@company.com",   "RR-2024-104", "ES index rebuild — risk scores",        "Session data needed to cross-reference user activity against risk score updates.",                                      "approved", null,               "15 Jun 2026"],
  ];
  for (const [id, dbId, reqBy, rrId, rrTitle, just, status, denial, resolved] of reqs) {
    const submittedDate = id === "sar-1" ? "13 Jun 2026" : id === "sar-2" ? "11 Jun 2026" : "14 Jun 2026";
    await query(
      "INSERT INTO source_access_requests (id, db_id, requested_by, rr_id, rr_title, justification, status, denial_reason, submitted_date, resolved_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unix_timestamp())",
      [id, dbId, reqBy, rrId, rrTitle, just, status, denial, submittedDate, resolved]
    );
  }

  const impacts: [string, string, string, string, string, string, string, string | null][] = [
    ["imp-n-1",  "Payments Team",       "k.patel@company.com",     "RR-2024-112", "Hive partition rewrite — analytics", "Downstream payment reconciliation job reads from the affected table; latency may increase by 2–3 hours during migration window.",    "approved", null],
    ["imp-n-2",  "Payments Team",       "a.nguyen@company.com",    "RR-2024-112", "Hive partition rewrite — analytics", "Downstream payment reconciliation job reads from the affected table; latency may increase by 2–3 hours during migration window.",    "approved", null],
    ["imp-n-3",  "Risk & Compliance",   "l.zhao@company.com",      "RR-2024-112", "Hive partition rewrite — analytics", "Risk scoring pipeline depends on user_events; a 6-hour blackout window is expected during cutover.",                                "pending",  null],
    ["imp-n-4",  "Risk & Compliance",   "t.okafor@company.com",    "RR-2024-112", "Hive partition rewrite — analytics", "Risk scoring pipeline depends on user_events; a 6-hour blackout window is expected during cutover.",                                "pending",  null],
    ["imp-n-5",  "Data Platform",       "s.mehta@company.com",     "RR-2024-112", "Hive partition rewrite — analytics", "Metastore sync jobs will be blocked during the rewrite. Coordination required with Data Platform on-call.",                         "pending",  null],
    ["imp-n-6",  "Data Platform",       "c.rodriguez@company.com", "RR-2024-112", "Hive partition rewrite — analytics", "Metastore sync jobs will be blocked during the rewrite. Coordination required with Data Platform on-call.",                         "approved", null],
    ["imp-n-7",  "Marketing Analytics", "j.kim@company.com",       "RR-2024-112", "Hive partition rewrite — analytics", "Campaign attribution reports sourced from the affected table will be unavailable for up to 8 hours.",                               "pending",  null],
    ["imp-n-8",  "Marketing Analytics", "b.williams@company.com",  "RR-2024-112", "Hive partition rewrite — analytics", "Campaign attribution reports sourced from the affected table will be unavailable for up to 8 hours.",                               "pending",  null],
    ["imp-n-9",  "Finance Reporting",   "p.gupta@company.com",     "RR-2024-112", "Hive partition rewrite — analytics", "Monthly cost allocation roll-ups will be delayed. Finance team lead has been notified separately.",                                  "approved", null],
    ["imp-n-10", "Fraud Detection",     "m.hassan@company.com",    "RR-2024-112", "Hive partition rewrite — analytics", "Real-time fraud scoring reads stale partitions during migration. Fallback to batch mode for the window.",                            "pending",  null],
    ["imp-n-11", "Fraud Detection",     "y.nakamura@company.com",  "RR-2024-112", "Hive partition rewrite — analytics", "Real-time fraud scoring reads stale partitions during migration. Fallback to batch mode for the window.",                            "rejected", "Insufficient rollback plan for real-time fraud scoring; risk of silent failures during migration window."],
    ["imp-n-12", "Customer Success",    "d.osei@company.com",      "RR-2024-112", "Hive partition rewrite — analytics", "Customer health dashboards will show stale data for up to 8 hours. CX leads have been informed.",                                   "pending",  null],
  ];
  for (const [id, team, email, rrId, rrTitle, desc, status, rejection] of impacts) {
    await query(
      "INSERT INTO impact_notifications (id, owner_id, team, email, rr_id, rr_title, impact_description, notified_date, status, rejection_reason, created_at) VALUES (?, 'u1', ?, ?, ?, ?, ?, '16 Jun 2026', ?, ?, unix_timestamp())",
      [id, team, email, rrId, rrTitle, desc, status, rejection]
    );
  }

  const arbMeetings: [string, string, string, string, string, string, string, string[], string][] = [
    ["arb-m-1", "RR-2024-098", "Hive metastore cleanup — prod",        "2026-06-18T10:00:00", "Wed, 18 Jun 2026", "10:00 AM – 11:00 AM SGT", "Virtual",    ["r.chua@company.com", "s.mehta@company.com", "j.tan@company.com", "architecture-review@company.com"],             "Review proposed schema changes to the prod metastore. Assess risk of read-path breakage during migration. Sign-off required before deployment window."],
    ["arb-m-2", "RR-2024-112", "Hive partition rewrite — analytics",   "2026-07-10T14:00:00", "Fri, 10 Jul 2026", "2:00 PM – 3:00 PM SGT",   "In-Person",  ["r.chua@company.com", "k.patel@company.com", "l.zhao@company.com", "architecture-review@company.com"],            "Full ARB review of partition rewrite impact on downstream consumers. Cross-team sign-off required. Bring impact matrix and rollback plan."],
  ];
  for (const [id, rrId, rrTitle, iso, displayDate, time, type, attendees, agenda] of arbMeetings) {
    await query(
      "INSERT INTO arb_meetings (id, owner_id, rr_id, rr_title, meeting_iso, meeting_display_date, meeting_time, meeting_type, attendees, approved, rejected, rejection_reason, agenda, created_at) VALUES (?, 'u1', ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, ?, unix_timestamp())",
      [id, rrId, rrTitle, iso, displayDate, time, type, JSON.stringify(attendees), agenda]
    );
  }

  console.log("✓ My Approvals demo data seeded");
}

export async function ensureRRsSeeded() {
  const rows = await query<{ c: number }>("SELECT COUNT(*) AS c FROM rrs WHERE id = 'RR-2026-301'");
  if (Number(rows[0]?.c) > 0) return;

  const now = Math.floor(Date.now() / 1000);
  const day = 86400;

  // RR Form content — matches collectData() shape in RRFormPage.tsx
  const FORM = {
    areaPath: "DataPlatform\\Ingestion",
    iteration: "Sprint 42",
    userStoryId: "US-8841",
    featureId: "FEAT-2210",
    taskId: "TASK-90312",
    arbNumber: "ARB-2026-0142",
    useCases: [{ id: 1, description: "Finance needs T+1 transaction data for daily reconciliation dashboards." }],
    deploymentType: "automated",
    deploymentReasoning: "",
    relatedLinks: [{ id: 1, url: "https://jira.company.com/browse/DP-1121", comment: "Design doc" }],
    userStoryLinks: [{ id: 1, workItemId: "US-8841", comment: "Primary story" }],
    childTaskLinks: [{ id: 1, workItemId: "TASK-90313", comment: "Pipeline refactor" }],
    parentReleaseNumber: "RR-2026-118",
    parentBusinessUseCase: "BUC-014",
    regularisedCase: "",
    regularisedByTops: "",
    businessVertical: "finance",
    businessVerticalOther: "",
    platform: "databricks",
    platformOther: "",
    eta: "2026-08-15",
    etaChangeReason: "",
    estDevEffort: "12", estReleaseEffort: "4", actualDevEffort: "9", actualReleaseEffort: "2",
    originalEstimate: "16", remaining: "5", completed: "11",
  };

  // RR Document content — keys match SectionContent in RRDocumentPage.tsx
  const DOC = {
    "intro-brief":    "Migrate customer transaction data to the lakehouse for faster downstream analytics and SLA compliance.",
    "intro-desc":     "Refactor the nightly ETL pipeline (CUST_TXNS_DAILY) to read from Oracle via JDBC and write Parquet to /data/curated/cust_transactions/.",
    "intro-benefits": "30% reduction in query latency; meets the new T+1 SLA; removes dependency on the legacy Oracle warehouse.",
    "intro-scope":    "In scope: CUST_TXNS_DAILY pipeline, Oracle source, curated zone target. Out of scope: downstream Hive views (separate RR).",
    "tbl-retention":  "Hot: 90 days (curated zone). Cold: 1 year (archival). Deletion: automated after 3 years per policy DG-2026-07.",
    "tbl-arb":        "ARB submission ARB-2026-0142 approved 12 Jun 2026. Reference ticket: ARCH-8821.",
    "dlv-dashboards": "CUST_TXNS_DAILY Tableau report (Finance, Analytics); Looker dashboard LP-112 (refresh every 4h).",
    "dlv-impact":     "Downstream Hive views need partition refresh after cutover. No schema-breaking changes. Lineage updated in Collibra.",
  };

  const formJson = (title: string) => JSON.stringify({ ...FORM, title });
  const fullJson = (title: string) => JSON.stringify({ ...FORM, ...DOC, title });

  // One RR per lifecycle stage:
  // 301 empty draft → 302 approvals/team set up → 303 + RR form filled (privacy approved)
  // → 304 + RR document filled (tops reviewing) → 305 revise requested by RR Team
  // → 306 fully approved + TOPs deployment info (completed)
  const rrRows: (string | number | null)[][] = [
    ["RR-2026-301", "Realtime inventory sync",                    "Standard RR", "Pending",     null,         0,   "Alex Dev",  null,     "07 Jul 2026", "Alex Dev",    "07 Jul 2026", 0, null, null,                                              now - 1 * day],
    ["RR-2026-302", "Campaign attribution pipeline v2",           "Standard RR", "Pending",     "2026-09-01", 15,  "Priya PDM", null,     "05 Jul 2026", "Priya PDM",   "04 Jul 2026", 0, null, null,                                              now - 4 * day],
    ["RR-2026-303", "Customer 360 feature store onboarding",      "Standard RR", "In Progress", "2026-08-15", 40,  "Alex Dev",  "Sam RR", "03 Jul 2026", "Alex Dev",    "28 Jun 2026", 0, null, formJson("Customer 360 feature store onboarding"), now - 10 * day],
    ["RR-2026-304", "Migrate customer transactions to lakehouse", "Standard RR", "In Progress", "2026-08-15", 65,  "Alex Dev",  "Sam RR", "02 Jul 2026", "Alex Dev",    "20 Jun 2026", 0, null, fullJson("Migrate customer transactions to lakehouse"), now - 18 * day],
    ["RR-2026-305", "Fraud scoring nightly batch refactor",       "Standard RR", "In Progress", "2026-07-30", 55,  "Priya PDM", "Sam RR", "01 Jul 2026", "Sam RR",      "15 Jun 2026", 0, null, fullJson("Fraud scoring nightly batch refactor"),  now - 23 * day],
    ["RR-2026-306", "Sales ledger dedup pipeline",                "Standard RR", "Completed",   "2026-06-30", 100, "Alex Dev",  "Sam RR", "28 Jun 2026", "Taylor TOPs", "01 Jun 2026", 0, null, fullJson("Sales ledger dedup pipeline"),           now - 37 * day],
  ];
  for (const r of rrRows) {
    await query(
      "INSERT INTO rrs (id, title, type, status, eta, completion, created_by, rr_team_member, last_edited_date, last_edited_by, created_date, regularised_by_tops, tops_reasoning, form_data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      r
    );
  }

  // Approval stages: [rr_id, stage_id, status, updated_by, flags, seq]
  const reviseFlags = JSON.stringify({
    "intro-scope": "Scope must explicitly list the downstream Hive views affected by the cutover.",
    "tbl-retention": "Retention conflicts with policy DG-2026-07 — cold storage must be 2 years for fraud data.",
  });
  const stageRows: (string | number | null)[][] = [
    ["RR-2026-301", "privacy", "reviewing", null,            "{}", 0], ["RR-2026-301", "rr-team", "pending",  null,     "{}", 1], ["RR-2026-301", "tops", "pending",   null,          "{}", 2],
    ["RR-2026-302", "privacy", "reviewing", null,            "{}", 0], ["RR-2026-302", "rr-team", "pending",  null,     "{}", 1], ["RR-2026-302", "tops", "pending",   null,          "{}", 2],
    ["RR-2026-303", "privacy", "approved",  "Casey Privacy", "{}", 0], ["RR-2026-303", "rr-team", "reviewing","Sam RR", "{}", 1], ["RR-2026-303", "tops", "pending",   null,          "{}", 2],
    ["RR-2026-304", "privacy", "approved",  "Casey Privacy", "{}", 0], ["RR-2026-304", "rr-team", "approved", "Sam RR", "{}", 1], ["RR-2026-304", "tops", "reviewing", "Taylor TOPs", "{}", 2],
    ["RR-2026-305", "privacy", "approved",  "Casey Privacy", "{}", 0], ["RR-2026-305", "rr-team", "revise",   "Sam RR", reviseFlags, 1], ["RR-2026-305", "tops", "pending", null,      "{}", 2],
    ["RR-2026-306", "privacy", "approved",  "Casey Privacy", "{}", 0], ["RR-2026-306", "rr-team", "approved", "Sam RR", "{}", 1], ["RR-2026-306", "tops", "approved",  "Taylor TOPs", "{}", 2],
  ];
  for (const [rrId, stageId, status, updatedBy, flags, seq] of stageRows) {
    await query(
      "INSERT INTO rr_approval_stages (rr_id, stage_id, status, updated_at, updated_by, flags, seq) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [rrId, stageId, status, updatedBy ? now : null, updatedBy, flags, seq]
    );
  }

  // Team members for every RR past the empty-draft stage
  for (const rrId of ["RR-2026-302", "RR-2026-303", "RR-2026-304", "RR-2026-305", "RR-2026-306"]) {
    await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, 'developer', 'alex.dev@company.com')", [rrId]);
    await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, 'lead', 'lead.ops@company.com')", [rrId]);
    await query("INSERT INTO rr_members (rr_id, role, email) VALUES (?, 'pdm', 'priya.pdm@company.com')", [rrId]);
  }

  // Chat messages: [id, rr_id, stage_id, from_role, text]
  const chatRows: string[][] = [
    ["cm-seed-1", "RR-2026-303", "rr-team", "team", "Form received — reviewing the deployment plan and effort estimates now."],
    ["cm-seed-2", "RR-2026-305", "rr-team", "team", "Two fields need revision: the scope must list downstream Hive views, and retention must match policy DG-2026-07. Please resubmit."],
    ["cm-seed-3", "RR-2026-305", "rr-team", "you",  "Acknowledged — updating the scope and retention sections today."],
    ["cm-seed-4", "RR-2026-306", "tops",    "team", "All approvals complete. CR-104882 scheduled for the 28 Jun deployment window."],
  ];
  for (const [id, rrId, stageId, fromRole, text] of chatRows) {
    await query(
      "INSERT INTO chat_messages (id, rr_id, stage_id, from_role, text, timestamp, created_at) VALUES (?, ?, ?, ?, ?, '10:30 AM', ?)",
      [id, rrId, stageId, fromRole, text, now]
    );
  }

  // TOPs deployment info for the completed RR
  await query(
    "INSERT INTO tops_deployment_info (rr_id, cr_number, cr_executor, cr_presentation_date, planned_deployment) VALUES ('RR-2026-306', 'CR-104882', 'Taylor TOPs', '25 Jun 2026', '28 Jun 2026 02:00 SGT')"
  );

  console.log("✓ Lifecycle demo RRs seeded (RR-2026-301 … 306)");
}

export async function migratePasswordsIfNeeded() {
  const users = await query<{ id: string; password: string }>("SELECT id, password FROM users");

  // argon2 hashes can't be verified by bcrypt — delete and re-seed with bcrypt hashes
  if (users.some(u => u.password.startsWith("$argon2"))) {
    await query("DELETE FROM users");
    await seedIfEmpty();
    console.log("✓ Migrated argon2 → bcrypt: re-seeded users");
    return;
  }

  // Migrate any plaintext passwords (not yet hashed)
  const plaintext = users.filter(u => !u.password.startsWith("$2b$"));
  if (plaintext.length === 0) return;
  for (const u of plaintext) {
    const hashed = await pw.hash(u.password);
    await query("UPDATE users SET password = ? WHERE id = ?", [hashed, u.id]);
  }
  console.log(`✓ Migrated ${plaintext.length} plaintext password(s) to bcrypt`);
}
