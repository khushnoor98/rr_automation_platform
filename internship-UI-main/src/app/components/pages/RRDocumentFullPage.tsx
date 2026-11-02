import { useState, useEffect } from "react";
import { Renew } from "@carbon/icons-react";
import { SectionContent, SECTION_META, getSectionValidationFields } from "./RRDocumentPage";
import { SectionTabs, CompletionBar, RegularisedByTopsSection } from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { AIValidationModal } from "../shared/AIValidationModal";
import { evaluateFields } from "../shared/validation";
import { useAIValidation } from "../../../hooks/useAIValidation";
import { STAGES, STAGES_TOPS_REGULATED } from "./RRApprovalTypes";
import { dividerClass, font, fontSemi } from "../../styles/tokens";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";
import { useAttachments } from "../../../hooks/useAttachments";
import { useDocumentContext, derivedSummaries } from "../../../hooks/useDocumentContext";
import { useRevisionFocus, docSectionFor } from "../shared/revisionFocus";
import { PrivacyChecklist } from "../shared/PrivacyChecklist";
import { FieldFlagButton } from "./FieldFlagButton";
import { NoRRBanner, SaveButton, applyMasked, type SaveStatus } from "../shared/docForm";
import type { FieldMaskReport, ServerRR } from "../../../hooks/useRRs";

const SECTION_KEYS = Object.keys(SECTION_META);
const SECTION_TABS = SECTION_KEYS.map((k) => SECTION_META[k].title);

// Share of the document's checks (every tab) that pass for what has been entered so far.
function completionPct(formData: Record<string, string>, attached: string[], derived: Record<string, string>): number {
  const checks = SECTION_KEYS.flatMap((k) => evaluateFields(getSectionValidationFields(k, formData, attached, derived)));
  const counted = checks.filter((c) => c.status !== "skipped");
  return counted.length ? Math.round((counted.filter((c) => c.status === "pass").length / counted.length) * 100) : 0;
}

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
  saveStatus?: SaveStatus;
  maskTick?: number;
  rrLabel?: string;
  rrId?: string;
  attached: string[];
  derived: Record<string, string>;
  savedRR?: ServerRR;
}

function DocumentForm({ mode, privacyOnly, flags, onFlag, regularisedByTops, onRegularisedByTopsChange, topsReasoning, onTopsReasoningChange, formData, onFormChange, onSave, saveStatus, maskTick = 0, rrLabel, rrId, attached, derived, savedRR }: DocumentFormProps) {
  const isReviewer = mode === "reviewer";
  const { focusKey } = useRevisionFocus();
  const [activeTab, setActiveTab] = useState(() => {
    const section = focusKey ? docSectionFor(focusKey) : undefined;
    return privacyOnly ? "Infosec" : (section && SECTION_META[section]?.title) || SECTION_TABS[0];
  });
  const [showValidation, setShowValidation] = useState(false);
  const aiValidation = useAIValidation(savedRR, "rr-team", "document");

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
          {!isReviewer && <SaveButton onSave={onSave} status={saveStatus} />}
          {isReviewer && (
            <button
              onClick={() => { setShowValidation(true); void aiValidation.run(); }}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-blue-400 border border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/10 transition-colors ${font} shrink-0`}
            >
              <Renew size={14} />
              Validate with AI
            </button>
          )}
        </div>

        {!rrId && <NoRRBanner />}

        <div className="mt-4 mb-4">
          <CompletionBar pct={completionPct(formData, attached, derived)} />
        </div>

        {!privacyOnly && (
          <div className="mb-6">
            <SectionTabs tabs={SECTION_TABS} active={activeTab} onChange={setActiveTab} />
          </div>
        )}

        <div className={dividerClass} />

        {activeKey === "infosec" && (
          <PrivacyChecklist
            mode={privacyOnly ? "privacy" : isReviewer ? "reviewer" : "author"}
            dictionary={formData["infosec-dict"] ?? ""}
            samples={formData["infosec-sample"]}
            maskingReport={formData["masking-report"]}
            attached={attached}
            retentionAnswer={formData["tbl-retention-gt1y"]}
            showRetention
            piiTag={formData["tbl-pii-tag"]}
            piiVerifiedBy={formData["tbl-pii-verified-by"]}
            flagFor={isReviewer ? (key) => <FieldFlagButton fieldKey={key} flags={flags} onFlag={onFlag} /> : undefined}
          />
        )}

        <SectionContent
          key={`${activeKey}-${maskTick}`}
          section={activeKey}
          reviewerMode={isReviewer}
          flags={flags}
          onFlag={onFlag}
          formData={formData}
          onFormChange={onFormChange}
          rrId={rrId}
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
        checks={evaluateFields(getSectionValidationFields(activeKey, formData, attached, derived))}
        title={`AI Validation Results — ${SECTION_META[activeKey]?.title ?? ""}`}
        ai={aiValidation}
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
  const { data: files = [] } = useAttachments(rrId);
  const attached = files.map((f) => f.field_key);
  const { data: docCtx } = useDocumentContext(rrId);
  const derived = derivedSummaries(docCtx, attached);
  const [loadedFor, setLoadedFor] = useState("");
  useEffect(() => {
    if (!currentRR) return;
    setFormData((currentRR.form_data ?? {}) as Record<string, string>);
    setLoadedFor(currentRR.id);
  }, [currentRR?.id]);

  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [masked, setMasked] = useState<FieldMaskReport[]>([]);
  const [maskTick, setMaskTick] = useState(0);
  function handleSave() {
    if (!rrId) return;
    setMasked([]);
    updateRR.mutate({ id: rrId, form_data: formData }, {
      onSuccess: (updated) => {
        setSavedAt(new Date());
        const report = (updated.masking_report ?? []).filter((e) => e.count > 0 || e.kind === "unparsed");
        setMasked(report);
        // tables keep their own state, so hand them the masked values and remount them
        if (report.length) { setFormData((p) => applyMasked(p, updated)); setMaskTick((t) => t + 1); }
      },
    });
  }
  const saveStatus: SaveStatus = { pending: updateRR.isPending, error: (updateRR.error as Error | null)?.message ?? null, savedAt, masked };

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
        rrId={rrId}
        attached={attached}
        derived={derived}
        savedRR={currentRR}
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
        saveStatus={saveStatus}
        maskTick={maskTick}
      />
    </RRPageShell>
  );
}
