import {
  Field,
  SectionTabs,
  CompletionBar,
  AutomatedField,
  TextArea,
  EditableTable,
  UploadZone,
  ScreenshotCard,
  RegularisedByTopsSection,
} from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { RR_DOCUMENT_STAGES, STAGES_TOPS_REGULATED } from "./RRApprovalTypes";
import { inputClass, labelClass, dividerClass, font, fontSemi } from "../../styles/tokens";
import { useState, useEffect } from "react";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";

// ─── Deployment step ──────────────────────────────────────────────────────────

function DeployStep({
  num,
  label,
  hint,
  helperText,
}: {
  num: number;
  label: string;
  hint: string;
  helperText?: string;
}) {
  return (
    <div>
      <label className={labelClass}>
        <span className="flex items-center gap-2">
          <span
            className={`w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-semibold ${fontSemi} shrink-0 bg-blue-600`}
          >
            {num}
          </span>
          {label}
        </span>
      </label>
      {helperText && (
        <p className={`text-[11px] text-neutral-600 mb-1.5 ml-7 ${font}`}>{helperText}</p>
      )}
      <textarea
        placeholder={hint}
        rows={3}
        className={`${inputClass} resize-none`}
      />
    </div>
  );
}

const TABS = [
  "Basic Info",
  "Delivery",
  "Technical",
  "Approvals",
  "Deployment",
  "Test Results",
];

// ─── Minor RR form ────────────────────────────────────────────────────────────
interface MinorRRFormProps {
  regularisedByTops: boolean;
  onRegularisedByTopsChange: (v: boolean) => void;
  topsReasoning: string;
  onTopsReasoningChange: (v: string) => void;
  formData: Record<string, string>;
  onFormChange: (k: string, v: string) => void;
  onSave?: () => void;
}

function MinorRRForm({ regularisedByTops, onRegularisedByTopsChange, topsReasoning, onTopsReasoningChange, formData, onFormChange, onSave }: MinorRRFormProps) {
  const [activeTab, setActiveTab] = useState(TABS[0]);

  function renderTabContent() {
    switch (activeTab) {
      case "Basic Info":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Feature / User Story / Task">
              <AutomatedField
                hint="Auto-populated from linked Jira / feature registry"
                value="US-4821 · Add real-time reconciliation alerts"
                timestamp="Linked source: Jira · Last synced: Jun 2025"
              />
            </Field>
            <Field label="Parent Business Use Case Name">
              <AutomatedField
                hint="Auto-populated from parent RR"
                value="Revenue Reconciliation Platform — Phase 2"
              />
            </Field>
            <Field label="Parent RR Number">
              <AutomatedField hint="Auto-populated from parent RR" value="RR-2024-089" />
            </Field>
            <Field label="Business Description of Change" required>
              <TextArea
                placeholder="Describe the change being made in this minor release..."
                rows={3}
                defaultValue={formData["minor-change-desc"] ?? ""}
                onChange={(v) => onFormChange("minor-change-desc", v)}
              />
            </Field>
            <Field label="Business Benefit" required>
              <TextArea
                placeholder="Describe the measurable business value delivered (min 200 characters)..."
                rows={4}
                minChars={200}
                defaultValue={formData["minor-benefit"] ?? ""}
                onChange={(v) => onFormChange("minor-benefit", v)}
              />
            </Field>
            <Field label="Business and Retention Approval">
              <AutomatedField
                hint="Auto-populated after business sign-off workflow"
                value="Approved · D. Sharma (Business Lead)"
                timestamp="Approved: 14 Jun 2025 · Source: Approval workflow"
              />
            </Field>
          </div>
        );

      case "Delivery":
        return (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2 bg-neutral-900/60 border border-neutral-800 rounded-lg px-3 py-2.5">
              <span className={`text-[11px] text-neutral-500 ${font}`}>
                ℹ︎ If deployment is automated, deployment artifacts will be automatically referenced.
              </span>
            </div>
            <Field label="Delivery Artifacts" required>
              <EditableTable columns={["File Name", "Description", "Size", "Attachment"]} />
            </Field>
            <Field label="DAG Attachments" required>
              <EditableTable columns={["DAG Name", "Pipeline", "Version", "Status"]} />
            </Field>
            <Field label="Deployment Property Files">
              <EditableTable columns={["File Name", "Environment", "Config Key", "Last Modified"]} />
            </Field>
            <Field label="Delivery Notes">
              <TextArea
                placeholder="Any additional delivery notes or caveats..."
                rows={3}
                defaultValue={formData["minor-delivery-notes"] ?? ""}
                onChange={(v) => onFormChange("minor-delivery-notes", v)}
              />
            </Field>
          </div>
        );

      case "Technical":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Technical Enhancement Detail" required>
              <TextArea
                placeholder="Architecture notes, technical implementation details, component changes..."
                rows={5}
                defaultValue={formData["minor-technical-detail"] ?? ""}
                onChange={(v) => onFormChange("minor-technical-detail", v)}
              />
            </Field>
            <Field label="DFD Diagram">
              <UploadZone
                label="Upload DFD Diagram"
                hint="Drag & drop your DFD image or click to browse · PNG, JPG, PDF accepted"
              />
            </Field>
            <Field label="DFD Reference Table">
              <EditableTable columns={["Reference Dataset", "Source System", "Version", "Owner", "Last Validated"]} />
            </Field>
            <Field label="Impacted Tables" required>
              <EditableTable columns={["Table Name", "Layer", "Impact Type", "Description"]} />
            </Field>
            <Field label="Sample Data">
              <EditableTable columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} />
            </Field>
            <Field label="Impact Analysis" required>
              <TextArea
                placeholder="Explain technical impact — upstream dependencies, downstream consumers, data lineage changes..."
                rows={3}
                defaultValue={formData["minor-impact-analysis"] ?? ""}
                onChange={(v) => onFormChange("minor-impact-analysis", v)}
              />
            </Field>
            <Field label="Business / System Impact" required>
              <TextArea
                placeholder="Business impact summary — user-facing changes, system behaviour changes, SLA effects..."
                rows={3}
                defaultValue={formData["minor-system-impact"] ?? ""}
                onChange={(v) => onFormChange("minor-system-impact", v)}
              />
            </Field>
          </div>
        );

      case "Approvals":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Infosec Approval">
              <AutomatedField
                hint="Auto-populated after security review workflow completion"
                value="Approved · Infosec Team"
                timestamp="Approved: 10 Jun 2025 · Source: Security review workflow"
              />
            </Field>
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3 flex items-center justify-between">
              <div>
                <p className={`text-[13px] font-medium text-neutral-50 ${font}`}>Approval Evidence</p>
                <p className={`text-[11px] text-neutral-500 mt-0.5 ${font}`}>
                  Mail attachment and approval documentation auto-referenced
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-green-400">✓</span>
                <span className={`text-[12px] text-green-400 ${font}`}>Attached</span>
              </div>
            </div>
          </div>
        );

      case "Deployment":
        return (
          <div className="flex flex-col gap-4">
            <DeployStep
              num={1}
              label="Execution Steps"
              hint="List each deployment step in order. Include commands, scripts, and validation checks..."
              helperText="Document deployment activities step-by-step."
            />
            <DeployStep
              num={2}
              label="Rollback Steps"
              hint="List rollback actions in reverse deployment order. Include failure recovery guidance..."
              helperText="Document rollback activities in deployment order."
            />
            <DeployStep
              num={3}
              label="Sanity Steps"
              hint="Post-deployment validation queries, verification checklist, expected outputs..."
            />
          </div>
        );

      case "Test Results":
        return (
          <div className="grid grid-cols-4 gap-3">
            <ScreenshotCard label="WXM"          hint="Upload WXM test output" />
            <ScreenshotCard label="Dr. Elephant" hint="Upload Spark tuning screenshot" />
            <ScreenshotCard label="Sparklint"    hint="Upload Sparklint output" />
            <ScreenshotCard label="Airflow"      hint="Upload DAG run status" />
          </div>
        );

      default:
        return null;
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>RR Document</h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              Minor release request documentation — lightweight workflow, fewer fields
            </p>
          </div>
          <button
            onClick={onSave}
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors ${font} shrink-0 bg-blue-600`}
          >
            Save
          </button>
        </div>

        <div className="mt-4 mb-4">
          <CompletionBar pct={20} />
        </div>

        <div className="mb-6">
          <SectionTabs tabs={TABS} active={activeTab} onChange={setActiveTab} />
        </div>

        <div className={dividerClass} />

        {renderTabContent()}

        {activeTab === TABS[0] && (
          <RegularisedByTopsSection
            value={regularisedByTops}
            onChange={onRegularisedByTopsChange}
            reasoning={topsReasoning}
            onReasoningChange={onTopsReasoningChange}
          />
        )}

        <div className="h-10" />
      </div>
    </div>
  );
}

// ─── Main export ──────────────────────────────────────────────────────────────
export function MinorRRPage({ rrId, mode, reviewer }: { rrId?: string; mode?: "reviewer"; reviewer?: { name: string; initials: string } } = {}) {
  const [regularisedByTops, setRegularisedByTops] = useState(false);
  const [topsReasoning, setTopsReasoning] = useState("");
  const [formData, setFormData] = useState<Record<string, string>>({});
  const stages = regularisedByTops ? STAGES_TOPS_REGULATED : RR_DOCUMENT_STAGES;

  const { data: currentRR } = useRR(rrId ?? "");
  const updateRR = useUpdateRR();

  useEffect(() => {
    if (currentRR?.form_data) setFormData(currentRR.form_data as Record<string, string>);
    if (currentRR) {
      setRegularisedByTops(currentRR.regularised_by_tops ?? false);
      setTopsReasoning(currentRR.tops_reasoning ?? "");
    }
  }, [currentRR?.id]);

  function handleSave() {
    if (!rrId) return;
    updateRR.mutate({ id: rrId, form_data: formData, regularised_by_tops: regularisedByTops, tops_reasoning: topsReasoning });
  }

  return (
    <RRPageShell
      stages={stages}
      summary={{ documentType: "Minor RR", title: "Minor RR Document" }}
      mode={mode}
      reviewer={reviewer}
      showRevisions={mode !== "reviewer"}
      rrId={rrId}
    >
      <MinorRRForm
        key={currentRR ? rrId + "-loaded" : rrId ?? "new"}
        regularisedByTops={regularisedByTops}
        onRegularisedByTopsChange={setRegularisedByTops}
        topsReasoning={topsReasoning}
        onTopsReasoningChange={setTopsReasoning}
        formData={formData}
        onFormChange={(k, v) => setFormData((p) => ({ ...p, [k]: v }))}
        onSave={handleSave}
      />
    </RRPageShell>
  );
}
