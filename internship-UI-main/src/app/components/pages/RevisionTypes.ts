import { summarizeTable } from "../shared/tableData";

export interface RevisionItem {
  id: string;
  sectionLabel: string;
  fieldLabel: string;
  feedback: string;
  currentResponse: string;
  /** What the field held when the reviewer flagged it; undefined for flags raised before snapshots existed. */
  baseline?: string;
}

// Maps flag key prefixes → section label shown in RevisionCard
const SECTION_PREFIXES: [string, string][] = [
  ["intro-",      "Introduction"],
  ["data-",       "Data Paths"],
  ["table-",      "Table Information"],
  ["tbl-",        "Table Information"],
  ["dfd-",        "Data Flow Diagram"],
  ["delivery-",   "Delivery Checklist"],
  ["exec-",       "Execution Steps"],
  ["test-",       "Test Results"],
  ["useCase",     "Use Cases"],
  ["deployment",  "Deployment"],
  ["business",    "Business Info"],
  ["platform",    "Business Info"],
  ["eta",         "Delivery"],
  ["est",         "Efforts"],
  ["actual",      "Efforts"],
  ["original",    "Efforts"],
  ["remaining",   "Efforts"],
  ["completed",   "Efforts"],
  ["parent",      "Related Work"],
  ["regularised", "Related Work"],
  ["title",       "Task Details"],
  ["areaPath",    "Task Details"],
  ["iteration",   "Task Details"],
  ["userStory",   "Task Details"],
  ["featureId",   "Task Details"],
  ["taskId",      "Task Details"],
  ["arbNumber",   "Task Details"],
];

function sectionFor(key: string): string {
  for (const [prefix, label] of SECTION_PREFIXES) {
    if (key.startsWith(prefix)) return label;
  }
  return "General";
}

// Names for flagged fields whose key reads badly, so the developer sees the label from the form.
const FIELD_LABELS: Record<string, string> = {
  "tbl-pii-tag": "Databricks tag applied for PII / SPI columns",
  "tbl-pii-verified-by": "Tag verified by",
  "tbl-retention-gt1y": "Retention over the approval threshold",
  "retention-approval": "Retention approval mail",
  "infosec-approval": "Infosec / PII approval mail",
  "infosec-sample": "Sample Data",
  "infosec-dict": "Data Dictionary",
};

function humanize(key: string) {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  // use cases are listed from 1 on the form, but flagged by their position in the list (useCase-0 is "Use Case 1")
  const uc = /^useCase-(\d+)$/.exec(key);
  if (uc) return `Use Case ${Number(uc[1]) + 1}`;
  return key.replace(/[-_]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\b\w/g, (c) => c.toUpperCase());
}

// RR Form fields live in columns of the RR record, not in form_data, so their flag key maps to a column.
const RR_FIELD_COLUMN: Record<string, string> = {
  title: "title", areaPath: "area_path", iteration: "iteration", userStoryId: "user_story_id",
  featureId: "feature_id", taskId: "task_id", arbNumber: "arb_number", useCaseNumber: "use_case_number",
  deploymentType: "deployment_type", deploymentReasoning: "deployment_reasoning",
  businessVertical: "business_vertical", platform: "platform", eta: "eta", etaChangeReason: "eta_change_reason",
  estDevEffort: "est_dev_effort_hours", estReleaseEffort: "est_release_effort_hours",
  actualDevEffort: "actual_dev_effort_hours", actualReleaseEffort: "actual_release_effort_hours",
  originalEstimate: "original_estimate_hours", remaining: "remaining_hours", completed: "completed_hours",
  parentBusinessUseCase: "parent_business_use_case", parentReleaseNumber: "parent_rr_display_id",
  businessVerticalOther: "business_vertical_other", platformOther: "platform_other",
};

function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  const s = String(v);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);   // dates are shown day-month-year, as on the form
  return iso ? `${iso[3]}-${iso[2]}-${iso[1]}` : s;
}

/** What a flagged field holds right now: an RR Form column, or a saved RR Document field. */
export function currentValueFor(key: string, rr?: Record<string, unknown> | null): string {
  if (!rr) return "";
  // a use case is not a column or a document field: it is the Nth description in the RR's list
  const uc = /^useCase-(\d+)$/.exec(key);
  if (uc) {
    const list = (rr.use_cases ?? []) as { description?: string }[];
    return (list[Number(uc[1])]?.description ?? "").trim();
  }
  const column = RR_FIELD_COLUMN[key];
  if (column) return formatValue(rr[column]);
  const fd = (rr.form_data ?? {}) as Record<string, unknown>;
  // table fields are saved as JSON — show their rows as text, not raw JSON
  return typeof fd[key] === "string" ? summarizeTable(fd[key] as string) : "";
}

export function flagsToRevisions(
  flags: Record<string, string>,
  rr?: Record<string, unknown> | null,
  snapshot: Record<string, string> = {},
): RevisionItem[] {
  return Object.entries(flags)
    .filter(([, v]) => v)
    .map(([key, feedback]) => ({
      id: key,
      sectionLabel: sectionFor(key),
      fieldLabel: humanize(key),
      feedback,
      currentResponse: currentValueFor(key, rr),
      baseline: key in snapshot ? snapshot[key] : undefined,
    }));
}

export interface PreviousRoundItem {
  key: string;
  sectionLabel: string;
  fieldLabel: string;
  comment: string;      // what the reviewer asked for
  response: string;     // what the developer answered ("" if nothing)
  currentValue: string; // what the field holds now
}

/** The reviewer's side of a resubmission: each earlier flag next to the answer and the field's present value. */
export function previousRound(
  flags: Record<string, string>,
  responses: Record<string, string>,
  rr?: Record<string, unknown> | null,
): PreviousRoundItem[] {
  return Object.entries(flags)
    .filter(([, v]) => v)
    .map(([key, comment]) => ({
      key,
      sectionLabel: sectionFor(key),
      fieldLabel: humanize(key),
      comment,
      response: responses[key] ?? "",
      currentValue: currentValueFor(key, rr),
    }));
}

/** What each flagged field holds right now — stored with the send-back so the developer's fix can be checked against it. */
export function snapshotOf(flags: Record<string, string>, rr?: Record<string, unknown> | null): Record<string, string> {
  return Object.fromEntries(Object.entries(flags).filter(([, v]) => v).map(([key]) => [key, currentValueFor(key, rr)]));
}

/** The RR Form's own fields (columns of the RR record); every other flag key belongs to an RR Document section. */
export function isRRFormField(key: string): boolean {
  return key in RR_FIELD_COLUMN || key.startsWith("useCase") || key.endsWith("Other") || key === "parentReleaseNumber" || key === "regularisedByTops";
}
