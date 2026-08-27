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
}

function DocumentForm({ mode, privacyOnly, flags, onFlag, regularisedByTops, onRegularisedByTopsChange, topsReasoning, onTopsReasoningChange, formData, onFormChange, onSave }: DocumentFormProps) {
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
              {privacyOnly ? "RR Document — Infosec Review" : isReviewer ? "RR Document Review — RR-2024-112" : "RR Document"}
            </h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              {privacyOnly
                ? "Sample data and data dictionary for security review"
                : isReviewer
                ? "Reviewing submission — all fields are read-only"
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
          <CompletionBar pct={isReviewer ? 100 : 35} />
        </div>

        {!privacyOnly && (
          <div className="mb-6">
            <SectionTabs tabs={SECTION_TABS} active={activeTab} onChange={setActiveTab} />
          </div>
        )}

        <div className={dividerClass} />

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
        checks={evaluateFields(getSectionValidationFields(activeKey))}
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

  useEffect(() => {
    if (currentRR?.form_data) setFormData(currentRR.form_data as Record<string, string>);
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
        key={currentRR ? rrId + "-loaded" : rrId ?? "new"}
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
