import { useState } from "react";
import { Add, TrashCan } from "@carbon/icons-react";
import {
  Field,
  AutomatedField,
  TextArea,
  EditableTable,
  UploadZone,
  ScreenshotCard,
} from "../shared/FormPrimitives";
import { FieldFlagButton } from "./FieldFlagButton";
import { inputClass, labelClass, dividerClass, font } from "../../styles/tokens";
import type { FieldToValidate } from "../shared/validation";

// ─── Execution step field ─────────────────────────────────────────────────────
// Local to this file — used only by SectionContent's "execution-steps" case.

type StepStatus = "complete" | "error" | "pending";

function StepField({
  num,
  label,
  hint,
  isTable,
  columns,
  readOnly,
}: {
  num: number;
  label: string;
  hint: string;
  isTable?: boolean;
  columns?: string[];
  status?: StepStatus;
  readOnly?: boolean;
}) {
  return (
    <Field label="">
      <label className={labelClass}>
        <span className="flex items-center gap-1.5">
          <span className={`text-neutral-600 ${font}`}>{num}.</span>
          {label}
        </span>
      </label>
      {isTable && columns ? (
        <EditableTable columns={columns} readOnly={readOnly} />
      ) : (
        <TextArea placeholder={hint} rows={2} readOnly={readOnly} />
      )}
    </Field>
  );
}

// ─── Test statistics ──────────────────────────────────────────────────────────
const TEST_STATS = [
  { id: "TC-001", desc: "Load validation – source row count match", expected: "1,245,320 rows", actual: "1,245,320 rows", status: "PASS", by: "D. Sharma" },
  { id: "TC-002", desc: "Data type integrity check on all columns", expected: "No type mismatch", actual: "No type mismatch", status: "PASS", by: "A. Patel" },
  { id: "TC-003", desc: "Null value threshold < 0.01%", expected: "< 0.01% nulls", actual: "0.003% nulls", status: "PASS", by: "R. Singh" },
];

// ─── Section content map ──────────────────────────────────────────────────────
export const SECTION_META: Record<string, { title: string; subtitle: string }> = {
  introduction:        { title: "Introduction",       subtitle: "Business context, scope, and component details" },
  "data-paths":        { title: "Data Paths",          subtitle: "Source-to-destination paths, Kafka topics, and ES indices" },
  "table-information": { title: "Table Information",   subtitle: "Table metadata, job mapping, data dictionary, and retention" },
  dfd:                 { title: "Data Flow Diagram",   subtitle: "DFD upload and reference data" },
  "delivery-checklist":{ title: "Delivery Checklist",  subtitle: "End-user lists, reconciliation logs, and impact analysis" },
  "execution-steps":   { title: "Execution Steps",     subtitle: "Deployment workflow, rollback, and sanity steps" },
  "test-results":      { title: "Test Results",        subtitle: "Screenshots and dev test statistics" },
  infosec:             { title: "Infosec",             subtitle: "Sample data and data dictionary for security review" },
};

interface SectionContentProps {
  section: string;
  reviewerMode?: boolean;
  flags?: Record<string, string>;
  onFlag?: (key: string, comment: string) => void;
  formData?: Record<string, string>;
  onFormChange?: (key: string, v: string) => void;
}

export function SectionContent({ section, reviewerMode, flags = {}, onFlag, formData, onFormChange }: SectionContentProps) {
  const flag = (key: string) =>
    reviewerMode && onFlag ? (
      <FieldFlagButton fieldKey={key} flags={flags} onFlag={onFlag} />
    ) : null;

  switch (section) {
    case "introduction":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Business / Use Case Requirement Brief" flagButton={flag("intro-brief")}>
            <TextArea
              placeholder="Describe the business need driving this change..."
              rows={3}
              defaultValue={reviewerMode ? "Migrate customer transaction data to the new lakehouse architecture for faster downstream analytics and SLA compliance." : (formData?.["intro-brief"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-brief", v)}
            />
          </Field>
          <Field label="Business Description of Change" flagButton={flag("intro-desc")}>
            <TextArea
              placeholder="Summarize the system or process change being implemented..."
              defaultValue={reviewerMode ? "Refactor the nightly ETL pipeline (CUST_TXNS_DAILY) to read from Oracle DB2 via JDBC and write Parquet to HDFS zone /data/curated/cust_transactions/." : (formData?.["intro-desc"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-desc", v)}
            />
          </Field>
          <Field label="Business Benefits" flagButton={flag("intro-benefits")}>
            <TextArea
              placeholder="List expected benefits: cost savings, SLA improvement..."
              defaultValue={reviewerMode ? "30% reduction in query latency; meets new T+1 SLA requirement; removes dependency on legacy Oracle warehouse." : (formData?.["intro-benefits"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-benefits", v)}
            />
          </Field>
          <div className={dividerClass} />
          <Field label="List of KPIs" flagButton={flag("intro-kpis")}>
            <EditableTable columns={["KPI Name", "Target Value", "Measurement Method", "Owner"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Purpose and Scope" flagButton={flag("intro-scope")}>
            <TextArea
              placeholder="Define in-scope and out-of-scope components..."
              defaultValue={reviewerMode ? "In scope: CUST_TXNS_DAILY pipeline, Oracle source, HDFS target. Out of scope: downstream Hive views (separate RR)." : (formData?.["intro-scope"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-scope", v)}
            />
          </Field>
          <div className={dividerClass} />
          <Field label="Details of Components Used" flagButton={flag("intro-components")}>
            <EditableTable columns={["Component", "Version", "Environment", "Owner"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Checklist – Scripts" flagButton={flag("intro-scripts")}>
            <EditableTable columns={["Script Name", "Type", "Status", "Approver"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Checklist – Deployment & DAG Files" flagButton={flag("intro-dag")}>
            <EditableTable columns={["File Name", "Path", "Version", "Validated"]} readOnly={reviewerMode} />
          </Field>
        </div>
      );

    case "data-paths":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Source Path → Destination Path" flagButton={flag("paths-source")}>
            <EditableTable columns={["Source System", "Source Path", "Destination", "Target Path", "Format"]} readOnly={reviewerMode} />
          </Field>
          <div className={dividerClass} />
          <Field label="Kafka Topics Created" flagButton={flag("paths-kafka")}>
            <EditableTable columns={["Topic Name", "Partitions", "Retention", "Producer", "Consumer"]} readOnly={reviewerMode} />
          </Field>
          <Field label="ES Index Created" flagButton={flag("paths-es")}>
            <EditableTable columns={["Index Name", "Shards", "Replicas", "Mapping Version", "Status"]} readOnly={reviewerMode} />
          </Field>
        </div>
      );

    case "table-information":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Source Information Owner" flagButton={flag("tbl-owner")}>
            <AutomatedField hint="Auto-filled from CMDB system registry" />
          </Field>
          <Field label="Source Approval" flagButton={flag("tbl-src-approval")}>
            <AutomatedField hint="Auto-populated after owner sign-off workflow" />
          </Field>
          <Field label="Connectivity Information" flagButton={flag("tbl-connectivity")}>
            <AutomatedField hint="Auto-fetched: host, port, credentials from vault" />
          </Field>
          <div className={dividerClass} />
          <Field label="Source Table Name" flagButton={flag("tbl-src-name")}>
            <EditableTable columns={["DB", "Schema", "Table Name", "Row Count", "Refresh Frequency"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Final / Intermediate Table Name & Description" flagButton={flag("tbl-final-name")}>
            <EditableTable columns={["Layer", "Table Name", "Description", "Owner", "Partition Key"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Job Mapping" flagButton={flag("tbl-job-mapping")}>
            <EditableTable columns={["Job Name", "Source", "Target", "Schedule", "SLA"]} readOnly={reviewerMode} />
          </Field>
          <div className={dividerClass} />
          <Field label="Data Dictionary of All Tables" flagButton={flag("tbl-dict")}>
            <EditableTable columns={["Column", "Data Type", "Nullable", "Description", "PII Flag"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Final / Intermediate Table Sample" flagButton={flag("tbl-sample")}>
            <EditableTable columns={["Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Sample Data" flagButton={flag("tbl-sample-data")}>
            <EditableTable columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Final / Intermediate Table Data Frequency" flagButton={flag("tbl-freq")}>
            <EditableTable columns={["Table", "Update Freq", "Volume (rows/day)", "Peak Time"]} readOnly={reviewerMode} />
          </Field>
          <div className={dividerClass} />
          <Field label="Retention Period" flagButton={flag("tbl-retention")}>
            <TextArea
              placeholder="Define data retention policy: hot/cold/archive thresholds..."
              defaultValue={reviewerMode ? "Hot: 90 days (HDFS curated zone). Cold: 1 year (archival S3). Deletion: automated after 3 years per data governance policy DG-2024-07." : (formData?.["tbl-retention"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("tbl-retention", v)}
            />
          </Field>
          <Field label="ARB Detail" flagButton={flag("tbl-arb")}>
            <TextArea
              placeholder="Architecture Review Board submission reference and approval date..."
              defaultValue={reviewerMode ? "ARB submission ARB-2024-0419 approved 2024-10-12. Reference ticket: ARCH-8821." : (formData?.["tbl-arb"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("tbl-arb", v)}
            />
          </Field>
        </div>
      );

    case "dfd":
      return (
        <div className="flex flex-col gap-4">
          <Field label="DFD Diagram" flagButton={flag("dfd-diagram")}>
            <UploadZone label="Upload DFD Diagram" hint="Drag & drop your DFD image or click to browse · PNG, JPG, PDF accepted" />
          </Field>
          <div className={dividerClass} />
          <Field label="Reference Data" flagButton={flag("dfd-ref")}>
            <EditableTable columns={["Reference Dataset", "Source System", "Version", "Owner", "Last Validated"]} readOnly={reviewerMode} />
          </Field>
        </div>
      );

    case "delivery-checklist":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Business End Users" flagButton={flag("dlv-users")}>
            <AutomatedField hint="Auto-populated from AD directory and ITSM user registry" />
          </Field>
          <Field label="Dashboards & Reports Currently Running" flagButton={flag("dlv-dashboards")}>
            <TextArea
              placeholder="List all live dashboards impacted by this change..."
              defaultValue={reviewerMode ? "CUST_TXNS_DAILY Tableau report (stakeholders: Finance, Analytics); Looker dashboard LP-112 (refresh every 4h)." : (formData?.["dlv-dashboards"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("dlv-dashboards", v)}
            />
          </Field>
          <div className={dividerClass} />
          <Field label="Reconciliation Control Logs" flagButton={flag("dlv-recon")}>
            <EditableTable columns={["Control ID", "Type", "Source", "Target", "Threshold", "Status"]} readOnly={reviewerMode} />
          </Field>
          <Field label="Impact Analysis" flagButton={flag("dlv-impact")}>
            <TextArea
              placeholder="Describe downstream system impacts, data lineage changes..."
              defaultValue={reviewerMode ? "Downstream Hive views (VIEW_CUST_DAILY, VIEW_CUST_MONTHLY) will need partition refresh after cutover. No schema-breaking changes. Data lineage updated in Collibra." : (formData?.["dlv-impact"] ?? "")}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("dlv-impact", v)}
            />
          </Field>
        </div>
      );

    case "execution-steps":
      return (
        <div className="flex flex-col gap-4">
          <StepField num={1}  label="Pre Execution Steps"         hint="Validate environment, confirm backup snapshots, notify stakeholders..."            status="complete" readOnly={reviewerMode} />
          <StepField num={2}  label="CI/CD Location"              hint="" isTable columns={["Pipeline", "Repo URL", "Branch", "Approver", "Last Deployed"]} status="complete" readOnly={reviewerMode} />
          <StepField num={3}  label="Execution Steps"             hint="Step-by-step ordered execution guide with commands..."                            status="complete" readOnly={reviewerMode} />
          <StepField num={4}  label="AD Group / User Information"  hint="AD groups required, user accounts, service account names..."                      status="complete" readOnly={reviewerMode} />
          <StepField num={5}  label="Application Team Steps"      hint="App team configuration changes and restart procedures..."                         status="complete" readOnly={reviewerMode} />
          <StepField num={6}  label="Hadoop Admin Team Steps"     hint="HDFS permission grants, queue configuration, namenode steps..."                   status="complete" readOnly={reviewerMode} />
          <StepField num={7}  label="Database Team Steps"         hint="DDL execution, index creation, statistics update commands..."                     status="complete" readOnly={reviewerMode} />
          <StepField num={8}  label="Middleware Team Steps"       hint="MQ configuration, topic creation, connectivity testing..."                        status="complete" readOnly={reviewerMode} />
          <StepField num={9}  label="Reprocessing Steps (Failure)" hint="Define failure detection criteria and reprocessing triggers..."                   status="error"   readOnly={reviewerMode} />
          <StepField num={10} label="AD Group / User Info (Table)" hint="" isTable columns={["AD Group", "Permission Level", "Environment", "Expiry"]}     status="complete" readOnly={reviewerMode} />
          <StepField num={11} label="Sanity Steps"                hint="Validation queries and checks post-deployment..."                                  status="complete" readOnly={reviewerMode} />
          <StepField num={12} label="Rollback Steps"              hint="Step-by-step rollback instructions if deployment fails..."                         status="error"   readOnly={reviewerMode} />
          <StepField num={13} label="Data Migration"              hint="Historical data migration approach and cutover plan..."                            status="complete" readOnly={reviewerMode} />
          <div className={dividerClass} />
          <Field label="Infosec Approval" flagButton={flag("exec-infosec")}>
            <AutomatedField hint="Auto-populated after security review workflow completion" />
          </Field>
          <Field label="Ranger Policies" flagButton={flag("exec-ranger")}>
            <AutomatedField hint="Auto-fetched from Ranger admin API after policy creation" />
          </Field>
          <StepField num={16} label="Reprocess Failed Job" hint="Commands and runbook for reprocessing failed Airflow jobs..." status="pending" readOnly={reviewerMode} />
        </div>
      );

    case "test-results":
      return (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-4 gap-3">
            <ScreenshotCard label="Dev Test Screenshot"        hint="Upload dev test run output" />
            <ScreenshotCard label="Dr. Elephant (Tuning Tool)" hint="Upload Spark tuning screenshot" />
            <ScreenshotCard label="Airflow Screenshot"         hint="Upload DAG run status" />
            <ScreenshotCard label="Test Results Overview"      hint="Upload summary screenshot" />
          </div>
          <div className="border border-neutral-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-800 bg-neutral-900">
              <p className={`text-[13px] font-medium text-neutral-50 ${font}`}>Dev Test Statistics</p>
            </div>
            <table className={`w-full text-[12px] ${font}`}>
              <thead>
                <tr className="border-b border-neutral-800 bg-neutral-900/60">
                  {["Test Case ID", "Description", "Expected Result", "Actual Result", "Status", "Executed By"].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-left text-neutral-500 font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TEST_STATS.map((row) => (
                  <tr key={row.id} className="border-b border-neutral-800 last:border-0 hover:bg-neutral-900/40 transition-colors">
                    <td className="px-4 py-2.5 text-neutral-400">{row.id}</td>
                    <td className="px-4 py-2.5 text-neutral-300">{row.desc}</td>
                    <td className="px-4 py-2.5 text-neutral-400">{row.expected}</td>
                    <td className="px-4 py-2.5 text-neutral-400">{row.actual}</td>
                    <td className="px-4 py-2.5">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-green-900/40 text-green-400">{row.status}</span>
                    </td>
                    <td className="px-4 py-2.5 text-neutral-400">{row.by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );

    case "infosec":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Sample Data" flagButton={flag("infosec-sample")}>
            <EditableTable columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} readOnly={reviewerMode} />
          </Field>
          <div className={dividerClass} />
          <Field label="Data Dictionary" flagButton={flag("infosec-dict")}>
            <EditableTable columns={["Column", "Data Type", "Nullable", "Description", "PII Flag"]} readOnly={reviewerMode} />
          </Field>
        </div>
      );

    default:
      return null;
  }
}

// ─── Validation field descriptors (for the "Validate with AI" button) ────────
// Mirrors the fields rendered in SectionContent above. Text fields use the same
// mock reviewer content as a stand-in for "what was actually submitted" — swap
// for real per-RR data if/when this page starts reading live submissions.
export function getSectionValidationFields(section: string): FieldToValidate[] {
  switch (section) {
    case "introduction":
      return [
        { key: "intro-brief", label: "Business / Use Case Requirement Brief", kind: "text", value: "Migrate customer transaction data to the new lakehouse architecture for faster downstream analytics and SLA compliance." },
        { key: "intro-desc", label: "Business Description of Change", kind: "text", value: "Refactor the nightly ETL pipeline (CUST_TXNS_DAILY) to read from Oracle DB2 via JDBC and write Parquet to HDFS zone /data/curated/cust_transactions/." },
        { key: "intro-benefits", label: "Business Benefits", kind: "text", value: "30% reduction in query latency; meets new T+1 SLA requirement; removes dependency on legacy Oracle warehouse." },
        { key: "intro-kpis", label: "List of KPIs", kind: "table" },
        { key: "intro-scope", label: "Purpose and Scope", kind: "text", value: "In scope: CUST_TXNS_DAILY pipeline, Oracle source, HDFS target. Out of scope: downstream Hive views (separate RR)." },
        { key: "intro-components", label: "Details of Components Used", kind: "table" },
        { key: "intro-scripts", label: "Checklist – Scripts", kind: "table" },
        { key: "intro-dag", label: "Checklist – Deployment & DAG Files", kind: "table" },
      ];

    case "data-paths":
      return [
        { key: "paths-source", label: "Source Path → Destination Path", kind: "table" },
        { key: "paths-kafka", label: "Kafka Topics Created", kind: "table", required: false },
        { key: "paths-es", label: "ES Index Created", kind: "table", required: false },
      ];

    case "table-information":
      return [
        { key: "tbl-owner", label: "Source Information Owner", kind: "automated" },
        { key: "tbl-src-approval", label: "Source Approval", kind: "automated" },
        { key: "tbl-connectivity", label: "Connectivity Information", kind: "automated" },
        { key: "tbl-src-name", label: "Source Table Name", kind: "table" },
        { key: "tbl-final-name", label: "Final / Intermediate Table Name & Description", kind: "table" },
        { key: "tbl-job-mapping", label: "Job Mapping", kind: "table" },
        { key: "tbl-dict", label: "Data Dictionary of All Tables", kind: "table" },
        { key: "tbl-sample", label: "Final / Intermediate Table Sample", kind: "table" },
        { key: "tbl-sample-data", label: "Sample Data", kind: "table", required: false },
        { key: "tbl-freq", label: "Final / Intermediate Table Data Frequency", kind: "table", required: false },
        { key: "tbl-retention", label: "Retention Period", kind: "text", value: "Hot: 90 days (HDFS curated zone). Cold: 1 year (archival S3). Deletion: automated after 3 years per data governance policy DG-2024-07." },
        { key: "tbl-arb", label: "ARB Detail", kind: "text", value: "ARB submission ARB-2024-0419 approved 2024-10-12. Reference ticket: ARCH-8821." },
      ];

    case "dfd":
      return [
        { key: "dfd-diagram", label: "DFD Diagram", kind: "upload" },
        { key: "dfd-ref", label: "Reference Data", kind: "table", required: false },
      ];

    case "delivery-checklist":
      return [
        { key: "dlv-users", label: "Business End Users", kind: "automated" },
        { key: "dlv-dashboards", label: "Dashboards & Reports Currently Running", kind: "text", value: "CUST_TXNS_DAILY Tableau report (stakeholders: Finance, Analytics); Looker dashboard LP-112 (refresh every 4h)." },
        { key: "dlv-recon", label: "Reconciliation Control Logs", kind: "table" },
        { key: "dlv-impact", label: "Impact Analysis", kind: "text", value: "Downstream Hive views (VIEW_CUST_DAILY, VIEW_CUST_MONTHLY) will need partition refresh after cutover. No schema-breaking changes. Data lineage updated in Collibra." },
      ];

    case "execution-steps":
      return [
        { key: "exec-1", label: "1. Pre Execution Steps", kind: "status", status: "pass" },
        { key: "exec-2", label: "2. CI/CD Location", kind: "status", status: "pass" },
        { key: "exec-3", label: "3. Execution Steps", kind: "status", status: "pass" },
        { key: "exec-4", label: "4. AD Group / User Information", kind: "status", status: "pass" },
        { key: "exec-5", label: "5. Application Team Steps", kind: "status", status: "pass" },
        { key: "exec-6", label: "6. Hadoop Admin Team Steps", kind: "status", status: "pass" },
        { key: "exec-7", label: "7. Database Team Steps", kind: "status", status: "pass" },
        { key: "exec-8", label: "8. Middleware Team Steps", kind: "status", status: "pass" },
        { key: "exec-9", label: "9. Reprocessing Steps (Failure)", kind: "status", status: "fail" },
        { key: "exec-10", label: "10. AD Group / User Info (Table)", kind: "status", status: "pass" },
        { key: "exec-11", label: "11. Sanity Steps", kind: "status", status: "pass" },
        { key: "exec-12", label: "12. Rollback Steps", kind: "status", status: "fail" },
        { key: "exec-13", label: "13. Data Migration", kind: "status", status: "pass" },
        { key: "exec-infosec", label: "Infosec Approval", kind: "automated" },
        { key: "exec-ranger", label: "Ranger Policies", kind: "automated" },
        { key: "exec-16", label: "16. Reprocess Failed Job", kind: "status", status: "warning" },
      ];

    case "test-results":
      return [
        { key: "test-screenshot-dev", label: "Dev Test Screenshot", kind: "upload", required: false },
        { key: "test-screenshot-tuning", label: "Dr. Elephant (Tuning Tool)", kind: "upload", required: false },
        { key: "test-screenshot-airflow", label: "Airflow Screenshot", kind: "upload", required: false },
        { key: "test-screenshot-overview", label: "Test Results Overview", kind: "upload" },
        { key: "test-stats", label: "Dev Test Statistics", kind: "text", value: `${TEST_STATS.length} test cases recorded, all passing.` },
      ];

    case "infosec":
      return [
        { key: "infosec-sample", label: "Sample Data", kind: "table" },
        { key: "infosec-dict", label: "Data Dictionary", kind: "table" },
      ];

    default:
      return [];
  }
}

// ─── Main export ──────────────────────────────────────────────────────────────
export function RRDocumentPage({ section = "introduction" }: { section?: string }) {
  const meta = SECTION_META[section] ?? SECTION_META.introduction;

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-neutral-50 text-2xl font-semibold font-['Lexend:SemiBold',_sans-serif]">
              {meta.title}
            </h1>
            <p className={`text-neutral-500 text-sm mt-1 ${font}`}>{meta.subtitle}</p>
          </div>
          <button
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white ${font} bg-blue-600`}
          >
            Save
          </button>
        </div>

        <SectionContent section={section} />
        <div className="h-10" />
      </div>
    </div>
  );
}
