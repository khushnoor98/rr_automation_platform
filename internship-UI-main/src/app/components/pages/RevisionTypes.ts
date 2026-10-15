import { summarizeTable } from "../shared/tableData";

export interface RevisionItem {
  id: string;
  sectionLabel: string;
  fieldLabel: string;
  feedback: string;
  currentResponse: string;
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

function humanize(key: string) {
  return key.replace(/[-_]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function flagsToRevisions(
  flags: Record<string, string>,
  formData: Record<string, unknown> = {},
): RevisionItem[] {
  return Object.entries(flags)
    .filter(([, v]) => v)
    .map(([key, feedback]) => ({
      id: key,
      sectionLabel: sectionFor(key),
      fieldLabel: humanize(key),
      feedback,
      // table fields are saved as JSON — show their rows as text, not raw JSON
      currentResponse: typeof formData[key] === "string" ? summarizeTable(formData[key] as string) : "",
    }));
}
