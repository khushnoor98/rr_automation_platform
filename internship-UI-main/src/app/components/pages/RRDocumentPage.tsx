import { useState } from "react";
import { Add, TrashCan } from "@carbon/icons-react";
import {
  Field,
  TextArea,
  EditableTable,
} from "../shared/FormPrimitives";
import { FieldFlagButton } from "./FieldFlagButton";
import { inputClass, labelClass, dividerClass, font } from "../../styles/tokens";
import type { FieldToValidate } from "../shared/validation";
import { tableHasData } from "../shared/tableData";
import { AttachmentField } from "../shared/AttachmentField";
import { DerivedField, StatusChip } from "../shared/DerivedField";
import { useDocumentContext } from "../../../hooks/useDocumentContext";
import { useAttachments } from "../../../hooks/useAttachments";

// ─── Execution step field ─────────────────────────────────────────────────────
// Local to this file — used only by SectionContent's "execution-steps" case.

function StepField({
  num,
  label,
  hint,
  isTable,
  columns,
  readOnly,
  value,
  onChange,
}: {
  num: number;
  label: string;
  hint: string;
  isTable?: boolean;
  columns?: string[];
  readOnly?: boolean;
  value?: string;
  onChange?: (v: string) => void;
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
        <EditableTable columns={columns} readOnly={readOnly} value={value} onChange={onChange} />
      ) : (
        <TextArea placeholder={hint} rows={2} readOnly={readOnly} defaultValue={value ?? ""} onChange={onChange} />
      )}
    </Field>
  );
}

// Shows whether the Infosec / PII approval mail has actually been attached (it lives on the Infosec tab).
function InfosecMailStatus({ rrId }: { rrId?: string }) {
  const { data: files = [] } = useAttachments(rrId);
  const mail = files.find((f) => f.field_key === "infosec-approval");
  return (
    <DerivedField source="Infosec tab → approval mail" empty="">
      {mail ? (
        <div className="flex items-center justify-between gap-3">
          <span className={`text-[13px] text-neutral-100 truncate ${font}`}>{mail.file_name}</span>
          <StatusChip status="Approved" />
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className={`text-[13px] text-neutral-500 ${font}`}>No approval mail attached yet.</span>
          <StatusChip status="Pending" />
        </div>
      )}
    </DerivedField>
  );
}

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
  rrId?: string;
}

export function SectionContent({ section, reviewerMode, flags = {}, onFlag, formData, onFormChange, rrId }: SectionContentProps) {
  const { data: ctx } = useDocumentContext(rrId);
  const owners = [...new Set((ctx?.sources ?? []).map((s) => s.owner).filter((o): o is string => !!o))];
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
              defaultValue={formData?.["intro-brief"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-brief", v)}
            />
          </Field>
          <Field label="Business Description of Change" flagButton={flag("intro-desc")}>
            <TextArea
              placeholder="Summarize the system or process change being implemented..."
              defaultValue={formData?.["intro-desc"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-desc", v)}
            />
          </Field>
          <Field label="Business Benefits" flagButton={flag("intro-benefits")}>
            <TextArea
              placeholder="List expected benefits: cost savings, SLA improvement..."
              defaultValue={formData?.["intro-benefits"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-benefits", v)}
            />
          </Field>
          <div className={dividerClass} />
          <Field label="List of KPIs" flagButton={flag("intro-kpis")}>
            <EditableTable columns={["KPI Name", "Target Value", "Measurement Method", "Owner"]} readOnly={reviewerMode} value={formData?.["intro-kpis"]} onChange={(v) => onFormChange?.("intro-kpis", v)} />
          </Field>
          <Field label="Purpose and Scope" flagButton={flag("intro-scope")}>
            <TextArea
              placeholder="Define in-scope and out-of-scope components..."
              defaultValue={formData?.["intro-scope"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("intro-scope", v)}
            />
          </Field>
          <div className={dividerClass} />
          <Field label="Details of Components Used" flagButton={flag("intro-components")}>
            <EditableTable columns={["Component", "Version", "Environment", "Owner"]} readOnly={reviewerMode} value={formData?.["intro-components"]} onChange={(v) => onFormChange?.("intro-components", v)} />
          </Field>
          <Field label="Checklist – Scripts" flagButton={flag("intro-scripts")}>
            <EditableTable columns={["Script Name", "Type", "Status", "Approver"]} readOnly={reviewerMode} value={formData?.["intro-scripts"]} onChange={(v) => onFormChange?.("intro-scripts", v)} />
          </Field>
          <Field label="Checklist – Deployment & DAG Files" flagButton={flag("intro-dag")}>
            <EditableTable columns={["File Name", "Path", "Version", "Validated"]} readOnly={reviewerMode} value={formData?.["intro-dag"]} onChange={(v) => onFormChange?.("intro-dag", v)} />
          </Field>
        </div>
      );

    case "data-paths":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Source Path → Destination Path" flagButton={flag("paths-source")}>
            <EditableTable columns={["Source System", "Source Path", "Destination", "Target Path", "Format"]} readOnly={reviewerMode} value={formData?.["paths-source"]} onChange={(v) => onFormChange?.("paths-source", v)} />
          </Field>
          <div className={dividerClass} />
          <Field label="Kafka Topics Created" flagButton={flag("paths-kafka")}>
            <EditableTable columns={["Topic Name", "Partitions", "Retention", "Producer", "Consumer"]} readOnly={reviewerMode} value={formData?.["paths-kafka"]} onChange={(v) => onFormChange?.("paths-kafka", v)} />
          </Field>
          <Field label="ES Index Created" flagButton={flag("paths-es")}>
            <EditableTable columns={["Index Name", "Shards", "Replicas", "Mapping Version", "Status"]} readOnly={reviewerMode} value={formData?.["paths-es"]} onChange={(v) => onFormChange?.("paths-es", v)} />
          </Field>
        </div>
      );

    case "table-information":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Source Information Owner" flagButton={flag("tbl-owner")}>
            <DerivedField source="Approvals → Source Approval" empty="No source owner recorded yet — list the source tables under Approvals → Source Approval.">
              {owners.length > 0 && <p className={`text-[13px] text-neutral-100 ${font}`}>{owners.join(", ")}</p>}
            </DerivedField>
          </Field>
          <Field label="Source Approval" flagButton={flag("tbl-src-approval")}>
            <DerivedField source="Approvals → Source Approval" empty="No source tables are listed for this RR yet.">
              {ctx && ctx.sources.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {ctx.sources.map((s) => (
                    <div key={s.path} className="flex items-center justify-between gap-3">
                      <span className={`text-[13px] text-neutral-100 truncate ${font}`}>{s.path}</span>
                      <StatusChip status={s.status} />
                    </div>
                  ))}
                </div>
              )}
            </DerivedField>
          </Field>
          <Field label="Connectivity Information" flagButton={flag("tbl-connectivity")}>
            <TextArea
              placeholder="Host, port and where the credentials are held. JIBDL source → write NA."
              rows={2}
              defaultValue={formData?.["tbl-connectivity"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("tbl-connectivity", v)}
            />
            <div className="mt-2">
              <AttachmentField rrId={rrId} fieldKey="tbl-connectivity-confirm" label="TOPS confirmation" hint="Required for any source other than JIBDL" readOnly={reviewerMode} />
            </div>
          </Field>
          <div className={dividerClass} />
          <Field label="Source Table Name" flagButton={flag("tbl-src-name")}>
            <EditableTable columns={["DB", "Schema", "Table Name", "Row Count", "Refresh Frequency"]} readOnly={reviewerMode} value={formData?.["tbl-src-name"]} onChange={(v) => onFormChange?.("tbl-src-name", v)} />
          </Field>
          <Field label="Final / Intermediate Table Name & Description" flagButton={flag("tbl-final-name")}>
            <EditableTable columns={["Layer", "Table Name", "Description", "Owner", "Partition Key"]} readOnly={reviewerMode} value={formData?.["tbl-final-name"]} onChange={(v) => onFormChange?.("tbl-final-name", v)} />
          </Field>
          <Field label="Job Mapping" flagButton={flag("tbl-job-mapping")}>
            <EditableTable columns={["Job Name", "Source", "Target", "Schedule", "SLA"]} readOnly={reviewerMode} value={formData?.["tbl-job-mapping"]} onChange={(v) => onFormChange?.("tbl-job-mapping", v)} />
          </Field>
          <div className={dividerClass} />
          <Field label="Data Dictionary of All Tables" flagButton={flag("tbl-dict")}>
            <EditableTable columns={["Column", "Data Type", "Nullable", "Description", "PII Flag"]} readOnly={reviewerMode} value={formData?.["tbl-dict"]} onChange={(v) => onFormChange?.("tbl-dict", v)} />
          </Field>
          <Field label="Final / Intermediate Table Sample" flagButton={flag("tbl-sample")}>
            <EditableTable columns={["Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} readOnly={reviewerMode} value={formData?.["tbl-sample"]} onChange={(v) => onFormChange?.("tbl-sample", v)} />
          </Field>
          <Field label="Sample Data" flagButton={flag("tbl-sample-data")}>
            <EditableTable columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} readOnly={reviewerMode} value={formData?.["tbl-sample-data"]} onChange={(v) => onFormChange?.("tbl-sample-data", v)} />
          </Field>
          <Field label="Final / Intermediate Table Data Frequency" flagButton={flag("tbl-freq")}>
            <EditableTable columns={["Table", "Update Freq", "Volume (rows/day)", "Peak Time"]} readOnly={reviewerMode} value={formData?.["tbl-freq"]} onChange={(v) => onFormChange?.("tbl-freq", v)} />
          </Field>
          <div className={dividerClass} />
          <Field label="Retention Period" flagButton={flag("tbl-retention")}>
            <TextArea
              placeholder="Define data retention policy: hot/cold/archive thresholds..."
              defaultValue={formData?.["tbl-retention"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("tbl-retention", v)}
            />
          </Field>
          <Field label="Retention over 1 year?" flagButton={flag("tbl-retention-gt1y")}>
            <div className="flex gap-2">
              {["Yes", "No"].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={reviewerMode}
                  onClick={() => onFormChange?.("tbl-retention-gt1y", opt)}
                  className={`px-4 py-1.5 rounded-lg text-xs border transition-colors ${font} ${
                    formData?.["tbl-retention-gt1y"] === opt
                      ? "bg-blue-600 border-blue-600 text-white"
                      : "bg-neutral-900 border-neutral-800 text-neutral-400 hover:border-neutral-600"
                  } ${reviewerMode ? "cursor-default" : ""}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </Field>
          {formData?.["tbl-retention-gt1y"] === "Yes" && (
            <Field label="Retention approval mail" flagButton={flag("retention-approval")}>
              <AttachmentField rrId={rrId} fieldKey="retention-approval" hint="Retention beyond 1 year needs its approval mail attached" readOnly={reviewerMode} required />
            </Field>
          )}
          <Field label="ARB Detail" flagButton={flag("tbl-arb")}>
            <TextArea
              placeholder="Architecture Review Board submission reference and approval date..."
              defaultValue={formData?.["tbl-arb"] ?? ""}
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
            <AttachmentField rrId={rrId} fieldKey="dfd-diagram" hint="PNG, JPG or PDF · up to 8 MB" readOnly={reviewerMode} />
          </Field>
          <div className={dividerClass} />
          <Field label="Reference Data" flagButton={flag("dfd-ref")}>
            <EditableTable columns={["Reference Dataset", "Source System", "Version", "Owner", "Last Validated"]} readOnly={reviewerMode} value={formData?.["dfd-ref"]} onChange={(v) => onFormChange?.("dfd-ref", v)} />
          </Field>
        </div>
      );

    case "delivery-checklist":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Business End Users" flagButton={flag("dlv-users")}>
            <TextArea
              placeholder="Who uses this data — teams, roles, or distribution lists."
              rows={2}
              defaultValue={formData?.["dlv-users"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("dlv-users", v)}
            />
          </Field>
          <Field label="Dashboards & Reports Currently Running" flagButton={flag("dlv-dashboards")}>
            <TextArea
              placeholder="List all live dashboards impacted by this change..."
              defaultValue={formData?.["dlv-dashboards"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("dlv-dashboards", v)}
            />
          </Field>
          <div className={dividerClass} />
          <Field label="Reconciliation Control Logs" flagButton={flag("dlv-recon")}>
            <EditableTable columns={["Control ID", "Type", "Source", "Target", "Threshold", "Status"]} readOnly={reviewerMode} value={formData?.["dlv-recon"]} onChange={(v) => onFormChange?.("dlv-recon", v)} />
          </Field>
          <Field label="Impact Analysis" flagButton={flag("dlv-impact")}>
            <TextArea
              placeholder="Describe downstream system impacts, data lineage changes..."
              defaultValue={formData?.["dlv-impact"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("dlv-impact", v)}
            />
          </Field>
        </div>
      );

    case "execution-steps":
      return (
        <div className="flex flex-col gap-4">
          <StepField num={1}  label="Pre Execution Steps"         hint="Validate environment, confirm backup snapshots, notify stakeholders..." value={formData?.["exec-1"]} onChange={(v) => onFormChange?.("exec-1", v)} readOnly={reviewerMode} />
          <StepField num={2}  label="CI/CD Location"              hint="" isTable columns={["Pipeline", "Repo URL", "Branch", "Approver", "Last Deployed"]} value={formData?.["exec-2"]} onChange={(v) => onFormChange?.("exec-2", v)} readOnly={reviewerMode} />
          <StepField num={3}  label="Execution Steps"             hint="Step-by-step ordered execution guide with commands..." value={formData?.["exec-3"]} onChange={(v) => onFormChange?.("exec-3", v)} readOnly={reviewerMode} />
          <StepField num={4}  label="AD Group / User Information"  hint="AD groups required, user accounts, service account names..." value={formData?.["exec-4"]} onChange={(v) => onFormChange?.("exec-4", v)} readOnly={reviewerMode} />
          <StepField num={5}  label="Application Team Steps"      hint="App team configuration changes and restart procedures..." value={formData?.["exec-5"]} onChange={(v) => onFormChange?.("exec-5", v)} readOnly={reviewerMode} />
          <StepField num={6}  label="Hadoop Admin Team Steps"     hint="HDFS permission grants, queue configuration, namenode steps..." value={formData?.["exec-6"]} onChange={(v) => onFormChange?.("exec-6", v)} readOnly={reviewerMode} />
          <StepField num={7}  label="Database Team Steps"         hint="DDL execution, index creation, statistics update commands..." value={formData?.["exec-7"]} onChange={(v) => onFormChange?.("exec-7", v)} readOnly={reviewerMode} />
          <StepField num={8}  label="Middleware Team Steps"       hint="MQ configuration, topic creation, connectivity testing..." value={formData?.["exec-8"]} onChange={(v) => onFormChange?.("exec-8", v)} readOnly={reviewerMode} />
          <StepField num={9}  label="Reprocessing Steps (Failure)" hint="Define failure detection criteria and reprocessing triggers..." value={formData?.["exec-9"]} onChange={(v) => onFormChange?.("exec-9", v)} readOnly={reviewerMode} />
          <StepField num={10} label="AD Group / User Info (Table)" hint="" isTable columns={["AD Group", "Permission Level", "Environment", "Expiry"]} value={formData?.["exec-10"]} onChange={(v) => onFormChange?.("exec-10", v)} readOnly={reviewerMode} />
          <StepField num={11} label="Sanity Steps"                hint="Validation queries and checks post-deployment..." value={formData?.["exec-11"]} onChange={(v) => onFormChange?.("exec-11", v)} readOnly={reviewerMode} />
          <StepField num={12} label="Rollback Steps"              hint="Step-by-step rollback instructions if deployment fails..." value={formData?.["exec-12"]} onChange={(v) => onFormChange?.("exec-12", v)} readOnly={reviewerMode} />
          <StepField num={13} label="Data Migration"              hint="Historical data migration approach and cutover plan..." value={formData?.["exec-13"]} onChange={(v) => onFormChange?.("exec-13", v)} readOnly={reviewerMode} />
          <div className={dividerClass} />
          <Field label="Infosec Approval" flagButton={flag("exec-infosec")}>
            <InfosecMailStatus rrId={rrId} />
          </Field>
          <Field label="Ranger Policies" flagButton={flag("exec-ranger")}>
            <TextArea
              placeholder="Ranger policies created for this release — names or links."
              rows={2}
              defaultValue={formData?.["exec-ranger"] ?? ""}
              readOnly={reviewerMode}
              onChange={(v) => onFormChange?.("exec-ranger", v)}
            />
          </Field>
          <StepField num={16} label="Reprocess Failed Job" hint="Commands and runbook for reprocessing failed Airflow jobs..." value={formData?.["exec-16"]} onChange={(v) => onFormChange?.("exec-16", v)} readOnly={reviewerMode} />
        </div>
      );

    case "test-results":
      return (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-4 gap-3">
            <AttachmentField rrId={rrId} fieldKey="test-screenshot-dev"      variant="card" label="Dev Test Screenshot"        hint="Dev test run output" readOnly={reviewerMode} />
            <AttachmentField rrId={rrId} fieldKey="test-screenshot-tuning"   variant="card" label="Dr. Elephant (Tuning Tool)" hint="Spark tuning screenshot" readOnly={reviewerMode} />
            <AttachmentField rrId={rrId} fieldKey="test-screenshot-airflow"  variant="card" label="Airflow Screenshot"         hint="DAG run status" readOnly={reviewerMode} />
            <AttachmentField rrId={rrId} fieldKey="test-screenshot-overview" variant="card" label="Test Results Overview"      hint="Summary screenshot" readOnly={reviewerMode} required />
          </div>
          <Field label="Dev Test Statistics" flagButton={flag("test-stats")}>
            <EditableTable
              columns={["Test Case ID", "Description", "Expected Result", "Actual Result", "Status", "Executed By"]}
              readOnly={reviewerMode}
              value={formData?.["test-stats"]}
              onChange={(v) => onFormChange?.("test-stats", v)}
            />
          </Field>
        </div>
      );

    case "infosec":
      return (
        <div className="flex flex-col gap-4">
          <Field label="Sample Data" flagButton={flag("infosec-sample")}>
            <EditableTable columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} readOnly={reviewerMode} value={formData?.["infosec-sample"]} onChange={(v) => onFormChange?.("infosec-sample", v)} />
          </Field>
          <div className={dividerClass} />
          <Field label="Infosec / PII Approval Mail (required for every release)" flagButton={flag("infosec-approval")}>
            <AttachmentField rrId={rrId} fieldKey="infosec-approval" hint="The approval mail confirming PII / Infosec sign-off · eml, msg, pdf, png, jpg" readOnly={reviewerMode} required />
          </Field>
          <div className={dividerClass} />
          <Field label="Data Dictionary" flagButton={flag("infosec-dict")}>
            <EditableTable columns={["Column", "Data Type", "Nullable", "Description", "PII Flag"]} readOnly={reviewerMode} value={formData?.["infosec-dict"]} onChange={(v) => onFormChange?.("infosec-dict", v)} />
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
function baseValidationFields(section: string): FieldToValidate[] {
  switch (section) {
    case "introduction":
      return [
        { key: "intro-brief", label: "Business / Use Case Requirement Brief", kind: "text" },
        { key: "intro-desc", label: "Business Description of Change", kind: "text" },
        { key: "intro-benefits", label: "Business Benefits", kind: "text" },
        { key: "intro-kpis", label: "List of KPIs", kind: "table" },
        { key: "intro-scope", label: "Purpose and Scope", kind: "text" },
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
        { key: "tbl-owner", label: "Source Information Owner", kind: "short" },
        { key: "tbl-src-approval", label: "Source Approval", kind: "short" },
        { key: "tbl-connectivity", label: "Connectivity Information", kind: "text", minLength: 2 },
        { key: "tbl-src-name", label: "Source Table Name", kind: "table" },
        { key: "tbl-final-name", label: "Final / Intermediate Table Name & Description", kind: "table" },
        { key: "tbl-job-mapping", label: "Job Mapping", kind: "table" },
        { key: "tbl-dict", label: "Data Dictionary of All Tables", kind: "table" },
        { key: "tbl-sample", label: "Final / Intermediate Table Sample", kind: "table" },
        { key: "tbl-sample-data", label: "Sample Data", kind: "table", required: false },
        { key: "tbl-freq", label: "Final / Intermediate Table Data Frequency", kind: "table", required: false },
        { key: "tbl-retention-gt1y", label: "Retention over 1 year?", kind: "short" },
        { key: "retention-approval", label: "Retention approval mail", kind: "upload", required: false },
        { key: "tbl-retention", label: "Retention Period", kind: "text" },
        { key: "tbl-arb", label: "ARB Detail", kind: "text" },
      ];

    case "dfd":
      return [
        { key: "dfd-diagram", label: "DFD Diagram", kind: "upload" },
        { key: "dfd-ref", label: "Reference Data", kind: "table", required: false },
      ];

    case "delivery-checklist":
      return [
        { key: "dlv-users", label: "Business End Users", kind: "text", minLength: 3 },
        { key: "dlv-dashboards", label: "Dashboards & Reports Currently Running", kind: "text" },
        { key: "dlv-recon", label: "Reconciliation Control Logs", kind: "table" },
        { key: "dlv-impact", label: "Impact Analysis", kind: "text" },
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
        { key: "exec-infosec", label: "Infosec Approval", kind: "short" },
        { key: "exec-ranger", label: "Ranger Policies", kind: "text", required: false },
        { key: "exec-16", label: "16. Reprocess Failed Job", kind: "status", required: false },
      ];

    case "test-results":
      return [
        { key: "test-screenshot-dev", label: "Dev Test Screenshot", kind: "upload", required: false },
        { key: "test-screenshot-tuning", label: "Dr. Elephant (Tuning Tool)", kind: "upload", required: false },
        { key: "test-screenshot-airflow", label: "Airflow Screenshot", kind: "upload", required: false },
        { key: "test-screenshot-overview", label: "Test Results Overview", kind: "upload" },
        { key: "test-stats", label: "Dev Test Statistics", kind: "table" },
      ];

    case "infosec":
      return [
        { key: "infosec-sample", label: "Sample Data", kind: "table" },
        { key: "infosec-approval", label: "Infosec / PII Approval Mail", kind: "upload" },
        { key: "infosec-dict", label: "Data Dictionary", kind: "table" },
      ];

    default:
      return [];
  }
}

// Evaluated against what the author actually entered: text fields by their content, tables by
// whether any cell has text, and the execution steps (which used to carry hard-coded
// pass/fail badges) the same way.
const TABLE_STEPS = new Set(["exec-2", "exec-10"]);
// Fields whose value is derived from other portal data, not typed (see useDocumentContext).
const DERIVED_KEYS: Record<string, true> = { "tbl-owner": true, "tbl-src-approval": true, "exec-infosec": true };

export function getSectionValidationFields(
  section: string,
  formData: Record<string, string> = {},
  attached: string[] = [],
  derived: Record<string, string> = {},
): FieldToValidate[] {
  return baseValidationFields(section).map((f): FieldToValidate => {
    const v = formData[f.key];
    if (f.key in DERIVED_KEYS) return { ...f, kind: "short", value: derived[f.key] ?? "" };
    if (f.kind === "upload") {
      // required only when the question that triggers it was answered Yes
      const required = f.key === "retention-approval" ? formData["tbl-retention-gt1y"] === "Yes" : f.required;
      return { ...f, required, value: attached.includes(f.key) ? "file" : "" };
    }
    if (f.kind === "table" || (f.kind === "status" && TABLE_STEPS.has(f.key))) {
      return { ...f, kind: "table", value: tableHasData(v) ? "rows" : "" };
    }
    if (f.kind === "status") return { ...f, kind: "text", status: undefined, value: v ?? "", minLength: 1 };
    if (f.kind === "text" || f.kind === "short") return { ...f, value: v ?? "" };
    return f;
  });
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
