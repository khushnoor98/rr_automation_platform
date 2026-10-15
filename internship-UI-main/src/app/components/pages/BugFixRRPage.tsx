import { useState, useEffect } from "react";
import { Add, TrashCan } from "@carbon/icons-react";
import { Field, SectionTabs, EditableTable, RegularisedByTopsSection } from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { STAGES, STAGES_TOPS_REGULATED } from "./RRApprovalTypes";
import { inputClass, labelClass, dividerClass, font, fontSemi } from "../../styles/tokens";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";

// ─── Step list ────────────────────────────────────────────────────────────────

function StepList({ label, placeholder }: { label: string; placeholder?: string }) {
  const [steps, setSteps] = useState([""]);
  const add = () => setSteps((p) => [...p, ""]);
  const remove = (i: number) => setSteps((p) => (p.length > 1 ? p.filter((_, idx) => idx !== i) : p));
  const update = (i: number, v: string) => setSteps((p) => p.map((s, idx) => (idx === i ? v : s)));

  return (
    <div>
      <label className={labelClass}>{label}</label>
      <div className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <div key={i} className="flex gap-2 items-start">
            <span className={`text-neutral-600 text-xs mt-2.5 w-5 shrink-0 text-right ${font}`}>
              {i + 1}.
            </span>
            <textarea
              rows={2}
              className={`${inputClass} flex-1 resize-none`}
              placeholder={placeholder ?? `Step ${i + 1}`}
              value={step}
              onChange={(e) => update(i, e.target.value)}
            />
            {steps.length > 1 && (
              <button
                type="button"
                onClick={() => remove(i)}
                className="mt-2 text-neutral-600 hover:text-red-400 transition-colors p-1 shrink-0"
              >
                <TrashCan size={14} />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={add}
          className={`flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-200 transition-colors ${font} mt-1`}
        >
          <Add size={14} /> Add step
        </button>
      </div>
    </div>
  );
}

const TABS = ["Bug / Task Info", "Analysis", "Impact", "Execution", "Rollback & Sanity"];

// ─── Bug Fix form ─────────────────────────────────────────────────────────────
interface BugFixFormProps {
  regularisedByTops: boolean;
  onRegularisedByTopsChange: (v: boolean) => void;
  topsReasoning: string;
  onTopsReasoningChange: (v: string) => void;
  formData: Record<string, string>;
  onFormChange: (k: string, v: string) => void;
  onSave?: () => void;
}

function BugFixForm({ regularisedByTops, onRegularisedByTopsChange, topsReasoning, onTopsReasoningChange, formData, onFormChange, onSave }: BugFixFormProps) {
  const [infosecApproval, setInfosecApproval] = useState(formData["bug-infosec-approval"] ?? "Pending");
  const [activeTab, setActiveTab] = useState(TABS[0]);

  function renderTabContent() {
    switch (activeTab) {
      case "Bug / Task Info":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Bug / Task">
              <input
                type="text"
                className={inputClass}
                placeholder="Bug or task identifier / description"
                defaultValue={formData["bug-task"] ?? ""}
                onChange={(e) => onFormChange("bug-task", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Parent Business Usecase Name">
                <input
                  type="text"
                  className={inputClass}
                  placeholder="e.g. Customer Risk Scoring Pipeline"
                  defaultValue={formData["bug-parent-usecase"] ?? ""}
                  onChange={(e) => onFormChange("bug-parent-usecase", e.target.value)}
                />
              </Field>
              <Field label="Parent RR Number">
                <input
                  type="text"
                  className={inputClass}
                  placeholder="e.g. RR-2024-0892"
                  defaultValue={formData["bug-parent-rr"] ?? ""}
                  onChange={(e) => onFormChange("bug-parent-rr", e.target.value)}
                />
              </Field>
            </div>
          </div>
        );

      case "Analysis":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Problem Statement">
              <textarea
                rows={3}
                className={`${inputClass} resize-none`}
                placeholder="Describe the problem clearly and concisely..."
                defaultValue={formData["bug-problem-statement"] ?? ""}
                onChange={(e) => onFormChange("bug-problem-statement", e.target.value)}
              />
            </Field>
            <Field label="RCA (Root Cause Analysis)">
              <textarea
                rows={3}
                className={`${inputClass} resize-none`}
                placeholder="Identify the root cause of the bug..."
                defaultValue={formData["bug-rca"] ?? ""}
                onChange={(e) => onFormChange("bug-rca", e.target.value)}
              />
            </Field>
            <Field label="Business Benefit">
              <textarea
                rows={3}
                className={`${inputClass} resize-none`}
                placeholder="Expected business benefit of applying this fix..."
                defaultValue={formData["bug-business-benefit"] ?? ""}
                onChange={(e) => onFormChange("bug-business-benefit", e.target.value)}
              />
            </Field>
            <Field label="Technical Fix Detail">
              <textarea
                rows={4}
                className={`${inputClass} resize-none`}
                placeholder="Describe the technical approach and changes being made..."
                defaultValue={formData["bug-technical-fix"] ?? ""}
                onChange={(e) => onFormChange("bug-technical-fix", e.target.value)}
              />
            </Field>
          </div>
        );

      case "Impact":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Impacted Table">
              <EditableTable columns={["Table Name", "DB / Schema", "Impact Type", "Row Estimate"]} />
            </Field>
            <Field label="Sample Data">
              <EditableTable columns={["Table Name", "Column Name", "Sample Value 1", "Sample Value 2", "Sample Value 3"]} />
            </Field>
            <Field label="Impacted Analysis">
              <textarea
                rows={3}
                className={`${inputClass} resize-none`}
                placeholder="Analysis of the impact on downstream systems and pipelines..."
                defaultValue={formData["bug-impacted-analysis"] ?? ""}
                onChange={(e) => onFormChange("bug-impacted-analysis", e.target.value)}
              />
            </Field>
            <Field label="Infosec Approval">
              <div className="flex gap-2">
                {(["Approved", "Pending", "Not Required"] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => { setInfosecApproval(opt); onFormChange("bug-infosec-approval", opt); }}
                    className={`px-4 py-2 rounded-lg text-sm ${font} border transition-colors ${
                      infosecApproval === opt
                        ? "bg-blue-600 border-blue-500 text-white"
                        : "bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-600"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </Field>
          </div>
        );

      case "Execution":
        return (
          <StepList label="Execution Steps" placeholder="Describe this execution step..." />
        );

      case "Rollback & Sanity":
        return (
          <div className="flex flex-col gap-6">
            <StepList label="Rollback Steps" placeholder="Describe this rollback step..." />
            <StepList label="Sanity Steps" placeholder="Sanity check / validation step..." />
          </div>
        );

      default:
        return null;
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>
              Bug Fix RR Document
            </h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              Complete the bug fix release request checklist
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded ${font} bg-yellow-900/40 text-yellow-400`}>
              Draft
            </span>
            <button
              onClick={onSave}
              className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors ${font} bg-blue-600`}
            >
              Save
            </button>
          </div>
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
export function BugFixRRPage({ rrId, mode, reviewer }: { rrId?: string; mode?: "reviewer"; reviewer?: { name: string; initials: string } } = {}) {
  const [regularisedByTops, setRegularisedByTops] = useState(false);
  const [topsReasoning, setTopsReasoning] = useState("");
  const [formData, setFormData] = useState<Record<string, string>>({});
  const stages = regularisedByTops ? STAGES_TOPS_REGULATED : STAGES;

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
      summary={{ documentType: "Bug Fix RR", title: "Bug Fix Document" }}
      mode={mode}
      reviewer={reviewer}
      rrId={rrId}
    >
      <BugFixForm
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
