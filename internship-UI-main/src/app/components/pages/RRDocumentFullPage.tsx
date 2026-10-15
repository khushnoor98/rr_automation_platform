import { useState, useEffect } from "react";
import { Renew } from "@carbon/icons-react";
import { SectionContent, SECTION_META, getSectionValidationFields } from "./RRDocumentPage";
import { SectionTabs, CompletionBar, RegularisedByTopsSection } from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { AIValidationModal } from "../shared/AIValidationModal";
import { evaluateFields } from "../shared/validation";
import { STAGES, STAGES_TOPS_REGULATED } from "./RRApprovalTypes";
import { dividerClass, font, fontSemi } from "../../styles/tokens";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";

const SECTION_KEYS = Object.keys(SECTION_META);

// Share of the document's checks (every tab) that pass for what has been entered so far.
function completionPct(formData: Record<string, string>): number {
  const checks = SECTION_KEYS.flatMap((k) => evaluateFields(getSectionValidationFields(k, formData)));
  return checks.length ? Math.round((checks.filter((c) => c.status === "pass").length / checks.length) * 100) : 0;
}

// The Privacy gate (process step 9) "confirms no PII exposure" — what to look at on this tab.
function PrivacyChecklist() {
  const items = [
    "Every column that could identify a person (name, email, phone, account, DOB, address) has PII Flag set.",
    "Sample values are masked or synthetic — no real personal data in the rows.",
    "Each flagged column has a description that says why it is needed.",
    "Retention (Table Information tab) is justified; over 1 year needs the approval mail attached.",
  ];
  return (
    <div className="mb-6 rounded-xl border border-neutral-800 bg-neutral-950 px-4 py-3">
      <p className={`text-xs text-neutral-400 mb-2 ${fontSemi}`}>What to verify</p>
      <ul className="flex flex-col gap-1">
        {items.map((t) => (
          <li key={t} className={`text-[12px] text-neutral-500 flex gap-2 ${font}`}><span className="text-neutral-700">•</span>{t}</li>
        ))}
      </ul>
      <p className={`text-[11px] text-neutral-600 mt-2 ${font}`}>Use the flag button beside a table to send it back to the developer with a comment.</p>
    </div>
  );
}
const SECTION_TABS = SECTION_KEYS.map((k) => SECTION_META[k].title);

// ─── Document form panel ──────────────────────────────────────────────────────
interface DocumentFormProps {
  mode?: "reviewer";
  privacyOnly?: boolean;
  flags: Record<string, string>;
  onFlag: (key: string, comment: string) => void;
  regularisedByTops: boolean;
  onRegularisedByTopsChange: (v: boolean) => void;
  topsReasoning: string;
  onTopsReasoningChange: (v: string) => void;
  formData: Record<string, string>;
  onFormChange: (k: string, v: string) => void;
  onSave?: () => void;
  rrLabel?: string;
}

function DocumentForm({ mode, privacyOnly, flags, onFlag, regularisedByTops, onRegularisedByTopsChange, topsReasoning, onTopsReasoningChange, formData, onFormChange, onSave, rrLabel }: DocumentFormProps) {
  const isReviewer = mode === "reviewer";
  const [activeTab, setActiveTab] = useState(privacyOnly ? "Infosec" : SECTION_TABS[0]);
  const [showValidation, setShowValidation] = useState(false);

  const activeKey = privacyOnly ? "infosec" : SECTION_KEYS[SECTION_TABS.indexOf(activeTab)];

  return (
    <div className="h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>
              {privacyOnly ? "RR Document — Infosec Review" : isReviewer ? `RR Document Review${rrLabel ? ` — ${rrLabel}` : ""}` : "RR Document"}
            </h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              {privacyOnly
                ? "Sample data and data dictionary for security review"
                : isReviewer
                ? "Reviewing the author's submission — all fields are read-only"
                : "Complete release request documentation — all sections in one page"}
            </p>
          </div>
          {!isReviewer && (
            <button
              onClick={onSave}
              className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors ${font} shrink-0 bg-blue-600`}
            >
              Save
            </button>
          )}
          {isReviewer && (
            <button
              onClick={() => setShowValidation(true)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-blue-400 border border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/10 transition-colors ${font} shrink-0`}
            >
              <Renew size={14} />
              Validate with AI
            </button>
          )}
        </div>

        <div className="mt-4 mb-4">
          <CompletionBar pct={completionPct(formData)} />
        </div>

        {!privacyOnly && (
          <div className="mb-6">
            <SectionTabs tabs={SECTION_TABS} active={activeTab} onChange={setActiveTab} />
          </div>
        )}

        <div className={dividerClass} />

        {privacyOnly && <PrivacyChecklist />}

        <SectionContent
          section={activeKey}
          reviewerMode={isReviewer}
          flags={flags}
          onFlag={onFlag}
          formData={formData}
          onFormChange={onFormChange}
        />

        {!isReviewer && activeKey === "introduction" && (
          <RegularisedByTopsSection
            value={regularisedByTops}
            onChange={onRegularisedByTopsChange}
            reasoning={topsReasoning}
            onReasoningChange={onTopsReasoningChange}
          />
        )}

        <div className="h-10" />
      </div>

      <AIValidationModal
        open={showValidation}
        onClose={() => setShowValidation(false)}
        checks={evaluateFields(getSectionValidationFields(activeKey, formData))}
        title={`AI Validation Results — ${SECTION_META[activeKey]?.title ?? ""}`}
      />
    </div>
  );
}

// ─── Main export ──────────────────────────────────────────────────────────────
export function RRDocumentFullPage({ mode, reviewer, rrId }: { mode?: "reviewer"; reviewer?: { name: string; initials: string }; rrId?: string }) {
  const privacyOnly = reviewer?.initials === "PR";
  const [flags, setFlags] = useState<Record<string, string>>({});
  const [regularisedByTops, setRegularisedByTops] = useState(false);
  const [topsReasoning, setTopsReasoning] = useState("");
  const [formData, setFormData] = useState<Record<string, string>>({});
  const flagCount = Object.values(flags).filter(Boolean).length;
  const handleFlag = (k: string, v: string) => setFlags((f) => ({ ...f, [k]: v }));
  const stages = regularisedByTops ? STAGES_TOPS_REGULATED : STAGES;

  const { data: currentRR } = useRR(rrId ?? "");
  const updateRR = useUpdateRR();

  // The fields (TextArea, EditableTable) read their starting value once, when they mount, so the
  // form must not mount until the saved content is in state: loadedFor flips in the same update as
  // setFormData and is part of the form's key, which remounts it with the real data.
  const [loadedFor, setLoadedFor] = useState("");
  useEffect(() => {
    if (!currentRR) return;
    setFormData((currentRR.form_data ?? {}) as Record<string, string>);
    setLoadedFor(currentRR.id);
  }, [currentRR?.id]);

  function handleSave() {
    if (!rrId) return;
    updateRR.mutate({ id: rrId, form_data: formData });
  }

  return (
    <RRPageShell
      stages={stages}
      summary={{ documentType: "Normal RR", title: "RR Document" }}
      mode={mode}
      reviewer={reviewer}
      flagCount={flagCount}
      flags={flags}
      showRevisions={mode !== "reviewer"}
      rrId={rrId}
    >
      <DocumentForm
        key={`${rrId ?? "new"}-${loadedFor}`}
        rrLabel={currentRR?.display_id ?? undefined}
        mode={mode}
        privacyOnly={privacyOnly}
        flags={flags}
        onFlag={handleFlag}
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
