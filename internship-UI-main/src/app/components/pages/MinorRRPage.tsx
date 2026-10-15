import { useState } from "react";
import { Field, SectionTabs, CompletionBar, RegularisedByTopsSection } from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { AttachmentField } from "../shared/AttachmentField";
import { DerivedField, StatusChip } from "../shared/DerivedField";
import { PrivacyChecklist } from "../shared/PrivacyChecklist";
import { NoRRBanner, SaveButton, type SaveStatus, BText, BTable, BSteps, useDocumentForm, completionOf, type Bind } from "../shared/docForm";
import { RR_DOCUMENT_STAGES, STAGES_TOPS_REGULATED } from "./RRApprovalTypes";
import { labelClass, dividerClass, font, fontSemi } from "../../styles/tokens";
import type { DocumentContext } from "../../../hooks/useDocumentContext";
import type { ServerRR } from "../../../hooks/useRRs";

// Minor RR document (RR_PROCESS_MAP §5.3). Everything on this page is either entered by the author and
// saved (one value per field key), derived from data the portal holds (shown with its source), or a
// file stored against the RR. It used to print fabricated approvals ("Infosec: Approved · 10 Jun
// 2025", "Parent RR: RR-2024-089") for every RR and gave reviewers an editable blank form.

const TABS = ["Basic Info", "Delivery", "Technical", "Approvals", "Deployment", "Test Results"];

// What counts toward the completion bar.
const REQUIRED = {
  text: ["minor-change-desc", "minor-benefit", "minor-technical-detail", "minor-impact-analysis", "minor-system-impact"],
  tables: ["minor-delivery-artifacts", "minor-dag", "minor-impacted"],
  steps: ["minor-exec-steps", "minor-rollback-steps", "minor-sanity-steps"],
  files: ["infosec-approval"],
};

function DeployStep({ num, label, children, helperText }: { num: number; label: string; children: React.ReactNode; helperText?: string }) {
  return (
    <div>
      <label className={labelClass}>
        <span className="flex items-center gap-2">
          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-semibold ${fontSemi} shrink-0 bg-blue-600`}>{num}</span>
          {label}
        </span>
      </label>
      {helperText && <p className={`text-[11px] text-neutral-600 mb-1.5 ml-7 ${font}`}>{helperText}</p>}
      {children}
    </div>
  );
}

interface FormProps {
  bind: Bind;
  flag: (key: string) => React.ReactNode;
  attached: string[];
  rrId?: string;
  rr?: ServerRR;
  ctx?: DocumentContext;
  reviewer?: { name: string; initials: string };
  regularisedByTops: boolean;
  onRegularisedByTopsChange: (v: boolean) => void;
  topsReasoning: string;
  onTopsReasoningChange: (v: string) => void;
  onSave?: () => void;
  saveStatus?: SaveStatus;
}

function MinorRRForm({ bind, flag, attached, rrId, rr, ctx, reviewer, regularisedByTops, onRegularisedByTopsChange, topsReasoning, onTopsReasoningChange, onSave, saveStatus }: FormProps) {
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const ro = bind.readOnly;
  const parentUseCase = ctx?.use_case ? `${ctx.use_case.use_case_number} — ${ctx.use_case.title}` : ctx?.parent.business_use_case || "";
  const parentRR = ctx?.parent.rr_display_id ?? "";
  const workItems = [
    rr?.user_story_id && `User Story ${rr.user_story_id}`,
    rr?.feature_id && `Feature ${rr.feature_id}`,
    rr?.task_id && `Task ${rr.task_id}`,
  ].filter(Boolean) as string[];

  function renderTabContent() {
    switch (activeTab) {
      case "Basic Info":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Feature / User Story / Task" flagButton={flag("minor-workitems")}>
              <DerivedField source="RR Form → Task Details" empty="No story, feature or task ID on the RR Form yet.">
                {workItems.length > 0 && <p className={`text-[13px] text-neutral-100 ${font}`}>{workItems.join(" · ")}</p>}
              </DerivedField>
            </Field>
            <Field label="Parent Business Use Case Name" flagButton={flag("minor-parent-usecase")}>
              <DerivedField source="RR Form → Parent Use Case" empty="No parent use case linked — pick one on the RR Form.">
                {parentUseCase && <p className={`text-[13px] text-neutral-100 ${font}`}>{parentUseCase}</p>}
              </DerivedField>
            </Field>
            <Field label="Parent RR Number" flagButton={flag("minor-parent-rr")}>
              <DerivedField source="RR Form → Related Work" empty="No parent RR set — add it on the RR Form (Related Work tab).">
                {parentRR && <p className={`text-[13px] text-neutral-100 ${font}`}>{parentRR}</p>}
              </DerivedField>
            </Field>
            <Field label="Business Description of Change" required flagButton={flag("minor-change-desc")}>
              <BText bind={bind} k="minor-change-desc" placeholder="Describe the change being made in this minor release..." />
            </Field>
            <Field label="Business Benefit" required flagButton={flag("minor-benefit")}>
              <BText bind={bind} k="minor-benefit" rows={4} minChars={200} placeholder="Describe the measurable business value delivered (min 200 characters)..." />
            </Field>
            <Field label="Business and Retention Approval" flagButton={flag("minor-business-approval")}>
              <DerivedField source="Approvals → Business Approval" empty="No business approval has been requested for this RR (the PDM raises it under Approvals).">
                {ctx && ctx.business.total > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className={`text-[13px] text-neutral-100 ${font}`}>{ctx.business.approved} of {ctx.business.total} approved</span>
                    <StatusChip status={ctx.business.approved === ctx.business.total ? "Approved" : "Pending"} />
                  </div>
                )}
              </DerivedField>
            </Field>
          </div>
        );

      case "Delivery":
        return (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-2 bg-neutral-900/60 border border-neutral-800 rounded-lg px-3 py-2.5">
              <span className={`text-[11px] text-neutral-500 ${font}`}>ℹ︎ If deployment is automated, deployment artifacts will be automatically referenced.</span>
            </div>
            <Field label="Delivery Artifacts" required flagButton={flag("minor-delivery-artifacts")}>
              <BTable bind={bind} k="minor-delivery-artifacts" columns={["File Name", "Description", "Size", "Attachment"]} />
            </Field>
            <Field label="DAG Attachments" required flagButton={flag("minor-dag")}>
              <BTable bind={bind} k="minor-dag" columns={["DAG Name", "Pipeline", "Version", "Status"]} />
            </Field>
            <Field label="Deployment Property Files" flagButton={flag("minor-props")}>
              <BTable bind={bind} k="minor-props" columns={["File Name", "Environment", "Config Key", "Last Modified"]} />
            </Field>
            <Field label="Delivery Notes" flagButton={flag("minor-delivery-notes")}>
              <BText bind={bind} k="minor-delivery-notes" placeholder="Any additional delivery notes or caveats..." />
            </Field>
          </div>
        );

      case "Technical":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Technical Enhancement Detail" required flagButton={flag("minor-technical-detail")}>
              <BText bind={bind} k="minor-technical-detail" rows={5} placeholder="Architecture notes, technical implementation details, component changes..." />
            </Field>
            <Field label="DFD Diagram" flagButton={flag("dfd-diagram")}>
              <AttachmentField rrId={rrId} fieldKey="dfd-diagram" hint="PNG, JPG or PDF · up to 8 MB" readOnly={ro} />
            </Field>
            <Field label="DFD Reference Table" flagButton={flag("minor-dfd-ref")}>
              <BTable bind={bind} k="minor-dfd-ref" columns={["Reference Dataset", "Source System", "Version", "Owner", "Last Validated"]} />
            </Field>
            <Field label="Impacted Tables" required flagButton={flag("minor-impacted")}>
              <BTable bind={bind} k="minor-impacted" columns={["Table Name", "Layer", "Impact Type", "Description"]} />
            </Field>
            <Field label="Sample Data" flagButton={flag("minor-sample")}>
              <BTable bind={bind} k="minor-sample" columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} />
            </Field>
            <Field label="Impact Analysis" required flagButton={flag("minor-impact-analysis")}>
              <BText bind={bind} k="minor-impact-analysis" placeholder="Explain technical impact — upstream dependencies, downstream consumers, data lineage changes..." />
            </Field>
            <Field label="Business / System Impact" required flagButton={flag("minor-system-impact")}>
              <BText bind={bind} k="minor-system-impact" placeholder="Business impact summary — user-facing changes, system behaviour changes, SLA effects..." />
            </Field>
          </div>
        );

      case "Approvals":
        return (
          <div className="flex flex-col gap-4">
            <PrivacyChecklist
              mode={reviewer?.initials === "PR" ? "privacy" : ro ? "reviewer" : "author"}
              samples={bind.formData["minor-sample"]}
              maskingReport={bind.formData["masking-report"]}
              attached={attached}
            />
            <Field label="Infosec / PII Approval Mail (required for every release)" required flagButton={flag("infosec-approval")}>
              <AttachmentField rrId={rrId} fieldKey="infosec-approval" hint="The approval mail confirming PII / Infosec sign-off · eml, msg, pdf, png, jpg" readOnly={ro} required />
            </Field>
          </div>
        );

      case "Deployment":
        return (
          <div className="flex flex-col gap-4">
            <Field label="" flagButton={flag("minor-exec-steps")}>
              <DeployStep num={1} label="Execution Steps" helperText="Document deployment activities step-by-step.">
                <BSteps bind={bind} k="minor-exec-steps" label="" placeholder="List each deployment step in order, with commands, scripts and validation checks..." />
              </DeployStep>
            </Field>
            <Field label="" flagButton={flag("minor-rollback-steps")}>
              <DeployStep num={2} label="Rollback Steps" helperText="Document rollback activities in deployment order.">
                <BSteps bind={bind} k="minor-rollback-steps" label="" placeholder="List rollback actions in reverse deployment order, with failure recovery guidance..." />
              </DeployStep>
            </Field>
            <Field label="" flagButton={flag("minor-sanity-steps")}>
              <DeployStep num={3} label="Sanity Steps">
                <BSteps bind={bind} k="minor-sanity-steps" label="" placeholder="Post-deployment validation queries, verification checklist, expected outputs..." />
              </DeployStep>
            </Field>
          </div>
        );

      case "Test Results":
        return (
          <div className="grid grid-cols-4 gap-3">
            <AttachmentField rrId={rrId} fieldKey="minor-test-wxm" variant="card" label="WXM" hint="WXM test output" readOnly={ro} />
            <AttachmentField rrId={rrId} fieldKey="minor-test-dr-elephant" variant="card" label="Dr. Elephant" hint="Spark tuning screenshot" readOnly={ro} />
            <AttachmentField rrId={rrId} fieldKey="minor-test-sparklint" variant="card" label="Sparklint" hint="Sparklint output" readOnly={ro} />
            <AttachmentField rrId={rrId} fieldKey="minor-test-airflow" variant="card" label="Airflow" hint="DAG run status" readOnly={ro} />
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
            <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>
              {ro ? `RR Document Review${rr?.display_id ? ` — ${rr.display_id}` : ""}` : "RR Document"}
            </h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              {ro ? "Reviewing the author's submission — all fields are read-only" : "Minor release request documentation — lightweight workflow, fewer fields"}
            </p>
          </div>
          {!ro && <SaveButton onSave={onSave} status={saveStatus} />}
        </div>

        {!rrId && !ro && <NoRRBanner />}

        <div className="mt-4 mb-4">
          <CompletionBar pct={completionOf(bind.formData, attached, REQUIRED)} />
        </div>

        <div className="mb-6">
          <SectionTabs tabs={TABS} active={activeTab} onChange={setActiveTab} />
        </div>

        <div className={dividerClass} />

        <div key={`${activeTab}-${bind.tick ?? 0}`}>{renderTabContent()}</div>

        {activeTab === TABS[0] && !ro && (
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

// ─── Main export ───────────────────────────────────────────────────────
export function MinorRRPage({ rrId, mode, reviewer }: { rrId?: string; mode?: "reviewer"; reviewer?: { name: string; initials: string } } = {}) {
  const d = useDocumentForm(rrId, mode);
  const stages = d.regularisedByTops ? STAGES_TOPS_REGULATED : RR_DOCUMENT_STAGES;

  return (
    <RRPageShell
      stages={stages}
      summary={{ documentType: "Minor RR", title: "Minor RR Document" }}
      mode={mode}
      reviewer={reviewer}
      flagCount={d.flagCount}
      flags={d.flags}
      showRevisions={mode !== "reviewer"}
      rrId={rrId}
    >
      <MinorRRForm
        key={`${rrId ?? "new"}-${d.loadedFor}`}
        bind={d.bind}
        flag={d.flag}
        attached={d.attached}
        rrId={rrId}
        rr={d.currentRR}
        ctx={d.ctx}
        reviewer={reviewer}
        regularisedByTops={d.regularisedByTops}
        onRegularisedByTopsChange={d.setRegularisedByTops}
        topsReasoning={d.topsReasoning}
        onTopsReasoningChange={d.setTopsReasoning}
        onSave={d.save}
        saveStatus={d.saveStatus}
      />
    </RRPageShell>
  );
}
