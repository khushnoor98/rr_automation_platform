import { useState } from "react";
import { Field, SectionTabs, CompletionBar, RegularisedByTopsSection } from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { AttachmentField } from "../shared/AttachmentField";
import { DerivedField } from "../shared/DerivedField";
import { PrivacyChecklist } from "../shared/PrivacyChecklist";
import { NoRRBanner, SaveButton, type SaveStatus, BInput, BText, BTable, BSteps, useDocumentForm, completionOf, type Bind } from "../shared/docForm";
import { STAGES, STAGES_TOPS_REGULATED } from "./RRApprovalTypes";
import { dividerClass, font, fontSemi } from "../../styles/tokens";
import type { DocumentContext } from "../../../hooks/useDocumentContext";
import type { ServerRR } from "../../../hooks/useRRs";

// Bug Fix RR document (RR_PROCESS_MAP §5.3). Author-entered fields are saved per key, the parent use
// case / RR number come from the RR Form, and the Infosec approval is a stored mail — it used to be a
// self-declared "Approved / Pending / Not Required" button group with nothing behind it.

const TABS = ["Bug / Task Info", "Analysis", "Impact", "Execution", "Rollback & Sanity"];

const REQUIRED = {
  text: ["bug-task", "bug-problem-statement", "bug-rca", "bug-technical-fix", "bug-impacted-analysis"],
  tables: ["bug-impacted-table"],
  steps: ["bug-exec-steps", "bug-rollback-steps", "bug-sanity-steps"],
  files: ["infosec-approval"],
};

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

function BugFixForm({ bind, flag, attached, rrId, rr, ctx, reviewer, regularisedByTops, onRegularisedByTopsChange, topsReasoning, onTopsReasoningChange, onSave, saveStatus }: FormProps) {
  const [activeTab, setActiveTab] = useState(TABS[0]);
  const ro = bind.readOnly;
  const parentUseCase = ctx?.use_case ? `${ctx.use_case.use_case_number} — ${ctx.use_case.title}` : ctx?.parent.business_use_case || "";
  const parentRR = ctx?.parent.rr_display_id ?? "";

  function renderTabContent() {
    switch (activeTab) {
      case "Bug / Task Info":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Bug / Task" required flagButton={flag("bug-task")}>
              <BInput bind={bind} k="bug-task" placeholder="Bug or task identifier / description" />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Parent Business Usecase Name" flagButton={flag("bug-parent-usecase")}>
                <DerivedField source="RR Form → Parent Use Case" empty="No parent use case linked — pick one on the RR Form.">
                  {parentUseCase && <p className={`text-[13px] text-neutral-100 ${font}`}>{parentUseCase}</p>}
                </DerivedField>
              </Field>
              <Field label="Parent RR Number" flagButton={flag("bug-parent-rr")}>
                <DerivedField source="RR Form → Related Work" empty="No parent RR set — add it on the RR Form (Related Work tab).">
                  {parentRR && <p className={`text-[13px] text-neutral-100 ${font}`}>{parentRR}</p>}
                </DerivedField>
              </Field>
            </div>
          </div>
        );

      case "Analysis":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Problem Statement" required flagButton={flag("bug-problem-statement")}>
              <BText bind={bind} k="bug-problem-statement" placeholder="Describe the problem clearly and concisely..." />
            </Field>
            <Field label="RCA (Root Cause Analysis)" required flagButton={flag("bug-rca")}>
              <BText bind={bind} k="bug-rca" placeholder="Identify the root cause of the bug..." />
            </Field>
            <Field label="Business Benefit" flagButton={flag("bug-business-benefit")}>
              <BText bind={bind} k="bug-business-benefit" placeholder="Expected business benefit of applying this fix..." />
            </Field>
            <Field label="Technical Fix Detail" required flagButton={flag("bug-technical-fix")}>
              <BText bind={bind} k="bug-technical-fix" rows={4} placeholder="Describe the technical approach and changes being made..." />
            </Field>
          </div>
        );

      case "Impact":
        return (
          <div className="flex flex-col gap-4">
            <PrivacyChecklist
              mode={reviewer?.initials === "PR" ? "privacy" : ro ? "reviewer" : "author"}
              samples={bind.formData["bug-sample"]}
              maskingReport={bind.formData["masking-report"]}
              attached={attached}
            />
            <Field label="Impacted Table" required flagButton={flag("bug-impacted-table")}>
              <BTable bind={bind} k="bug-impacted-table" columns={["Table Name", "DB / Schema", "Impact Type", "Row Estimate"]} />
            </Field>
            <Field label="Sample Data" flagButton={flag("bug-sample")}>
              <BTable bind={bind} k="bug-sample" columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} />
            </Field>
            <Field label="Impacted Analysis" required flagButton={flag("bug-impacted-analysis")}>
              <BText bind={bind} k="bug-impacted-analysis" placeholder="Analysis of the impact on downstream systems and pipelines..." />
            </Field>
            <Field label="Infosec / PII Approval Mail (required for every release)" required flagButton={flag("infosec-approval")}>
              <AttachmentField rrId={rrId} fieldKey="infosec-approval" hint="The approval mail confirming PII / Infosec sign-off · eml, msg, pdf, png, jpg" readOnly={ro} required />
            </Field>
          </div>
        );

      case "Execution":
        return (
          <Field label="" flagButton={flag("bug-exec-steps")}>
            <BSteps bind={bind} k="bug-exec-steps" label="Execution Steps" placeholder="Describe this execution step..." />
          </Field>
        );

      case "Rollback & Sanity":
        return (
          <div className="flex flex-col gap-6">
            <Field label="" flagButton={flag("bug-rollback-steps")}>
              <BSteps bind={bind} k="bug-rollback-steps" label="Rollback Steps" placeholder="Describe this rollback step..." />
            </Field>
            <Field label="" flagButton={flag("bug-sanity-steps")}>
              <BSteps bind={bind} k="bug-sanity-steps" label="Sanity Steps" placeholder="Sanity check / validation step..." />
            </Field>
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
              {ro ? `Bug Fix Document Review${rr?.display_id ? ` — ${rr.display_id}` : ""}` : "Bug Fix RR Document"}
            </h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              {ro ? "Reviewing the author's submission — all fields are read-only" : "Complete the bug fix release request checklist"}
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

// ─── Main export ─────────────────────────────────────────────────────
export function BugFixRRPage({ rrId, mode, reviewer }: { rrId?: string; mode?: "reviewer"; reviewer?: { name: string; initials: string } } = {}) {
  const d = useDocumentForm(rrId, mode);
  const stages = d.regularisedByTops ? STAGES_TOPS_REGULATED : STAGES;

  return (
    <RRPageShell
      stages={stages}
      summary={{ documentType: "Bug Fix RR", title: "Bug Fix Document" }}
      mode={mode}
      reviewer={reviewer}
      flagCount={d.flagCount}
      flags={d.flags}
      rrId={rrId}
    >
      <BugFixForm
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
