// RRFormPage.tsx
// "New Work Item — Release Task" form.
// Supports reviewer mode for the RR team: pre-filled, read-only, with field flagging.

import { useState, useRef, useEffect, useMemo } from "react";
import { Add, TrashCan, Link, Information, Renew } from "@carbon/icons-react";
import { Field, SectionTabs, RegularisedByTopsSection } from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { DarkSelect } from "../shared/DarkSelect";
import type { SelectOption } from "../shared/DarkSelect";
import { FieldFlagButton } from "./FieldFlagButton";
import { SaveButton, type SaveStatus } from "../shared/docForm";
import { DevFlagMarker, useRevisionFocus, rrFormTabFor } from "../shared/revisionFocus";
import { AIValidationModal } from "../shared/AIValidationModal";
import { evaluateFields } from "../shared/validation";
import { useAIValidation } from "../../../hooks/useAIValidation";
import type { FieldToValidate } from "../shared/validation";
import { RR_DOCUMENT_STAGES } from "./RRApprovalTypes";
import type { RRType } from "../sidebar/types";
import { inputClass, dividerClass, font, fontSemi } from "../../styles/tokens";

import type { RRSubmissionData } from "../../types/rrTypes";
import { useRR, useUpdateRR, useCreateRR, useSubmitRR, type ServerRR } from "../../../hooks/useRRs";
import { useUseCases, useARBs } from "../../../hooks/useRegistry";
import { TeamMembersEditor } from "../shared/TeamMembersEditor";
export type { RRSubmissionData };

// ─── Types ─────────────────────────────────────────────────────────────────────

type DeploymentType = "automated" | "hybrid" | "manual" | "";

interface BusinessUseCase { id: number; description: string; }
interface RelatedLink { id: number; url: string; comment: string; }
interface WorkItemLink { id: number; workItemId: string; comment: string; }

// ─── Inner form (extracted for RRPageShell reuse) ──────────────────────────────

function RRFormInner({
  rrType = "normal",
  mode,
  flags = {},
  onFlag,
  onValidChange,
  actualRRId,
  savedRR,
  submitter,
  initialData,
  onSave,
  onSubmitForReview,
  submitPending,
  saveStatus,
  submitResult,
}: {
  rrType?: RRType;
  mode?: "reviewer";
  flags?: Record<string, string>;
  onFlag?: (key: string, comment: string) => void;
  onValidChange?: (valid: boolean) => void;
  actualRRId?: string;
  /** The saved RR, for the AI validation to audit. */
  savedRR?: ServerRR;
  submitter?: string;
  initialData?: Record<string, unknown>;
  onSave?: (data: Record<string, unknown>) => void;
  onSubmitForReview?: (data: Record<string, unknown>) => void;
  submitPending?: boolean;
  saveStatus?: SaveStatus;
  submitResult?: { ok: true; displayId: string } | { ok: false; missing: string[] } | null;
}) {
  const isReviewer = mode === "reviewer";
  const isMinorOrBug = rrType === "minor" || rrType === "bug-fix";

  const d = initialData;
  const str = (k: string) => String(d?.[k] ?? "");

  const [title, setTitle] = useState(str("title"));
  const [areaPath, setAreaPath] = useState(str("areaPath"));
  const [iteration, setIteration] = useState(str("iteration"));
  const [userStoryId, setUserStoryId] = useState(str("userStoryId"));
  const [featureId, setFeatureId] = useState(str("featureId"));
  const [taskId, setTaskId] = useState(str("taskId"));
  const [arbNumber, setArbNumber] = useState(str("arbNumber"));
  const [useCaseNumber, setUseCaseNumber] = useState(str("useCaseNumber"));

  // Team (1 to 2 each). Seeded from the saved RR; always at least one empty row to type into.
  const savedTeam = (d?.members ?? {}) as { developers?: string[]; leads?: string[]; pdms?: string[] };
  const seed = (a?: string[]) => (a && a.length ? [...a] : [""]);
  const [team, setTeam] = useState({ developers: seed(savedTeam.developers), leads: seed(savedTeam.leads), pdms: seed(savedTeam.pdms) });

  // Use Case / ARB come from the registry (created beforehand under Identifiers), never typed.
  // Normal RR: its own use case + ARB. Minor / Bug Fix: a parent use case, no ARB.
  const { data: registryUseCases = [] } = useUseCases();
  const { data: registryARBs = [] } = useARBs();
  const useCaseOptions: SelectOption[] = [
    { value: "", label: "— None —" },
    ...registryUseCases.map((u) => ({ value: u.use_case_number, label: `${u.use_case_number} — ${u.title}` })),
  ];
  const arbOptions: SelectOption[] = [
    { value: "", label: "— None —" },
    ...registryARBs
      .filter((a) => !useCaseNumber || a.use_case_number === useCaseNumber)
      .map((a) => ({ value: a.arb_number, label: `${a.arb_number} — ${a.name}` })),
  ];
  const [useCases, setUseCases] = useState<BusinessUseCase[]>(() =>
    Array.isArray(d?.useCases) && (d.useCases as BusinessUseCase[]).length
      ? (d.useCases as BusinessUseCase[])
      : [{ id: 1, description: "" }]
  );
  const [deploymentType, setDeploymentType] = useState<DeploymentType>(str("deploymentType") as DeploymentType);
  const [deploymentReasoning, setDeploymentReasoning] = useState(str("deploymentReasoning"));
  const [relatedLinks, setRelatedLinks] = useState<RelatedLink[]>(() =>
    Array.isArray(d?.relatedLinks) && (d.relatedLinks as RelatedLink[]).length
      ? (d.relatedLinks as RelatedLink[])
      : [{ id: 1, url: "", comment: "" }]
  );
  const [userStoryLinks, setUserStoryLinks] = useState<WorkItemLink[]>(() =>
    Array.isArray(d?.userStoryLinks) && (d.userStoryLinks as WorkItemLink[]).length
      ? (d.userStoryLinks as WorkItemLink[])
      : [{ id: 1, workItemId: "", comment: "" }]
  );
  const [childTaskLinks, setChildTaskLinks] = useState<WorkItemLink[]>(() =>
    Array.isArray(d?.childTaskLinks) && (d.childTaskLinks as WorkItemLink[]).length
      ? (d.childTaskLinks as WorkItemLink[])
      : [{ id: 1, workItemId: "", comment: "" }]
  );
  const [parentReleaseNumber, setParentReleaseNumber] = useState(str("parentReleaseNumber"));
  const [parentBusinessUseCase, setParentBusinessUseCase] = useState(str("parentBusinessUseCase"));
  // Canonical boolean+reasoning shape (LAKEBASE_SCHEMA.md §1) — retires the free-text
  // regularisedCase/regularisedByTops pair this tab used to have, in favor of the same
  // shared RegularisedByTopsSection component MinorRRPage/BugFixRRPage already use.
  const [regularisedByTops, setRegularisedByTops] = useState(Boolean(d?.regularisedByTops));
  const [topsReasoning, setTopsReasoning] = useState(str("topsReasoning"));
  const [businessVertical, setBusinessVertical] = useState(str("businessVertical"));
  const [businessVerticalOther, setBusinessVerticalOther] = useState(str("businessVerticalOther"));
  const [platform, setPlatform] = useState(str("platform"));
  const [platformOther, setPlatformOther] = useState(str("platformOther"));
  const [eta, setEta] = useState(str("eta"));
  const [etaChangeReason, setEtaChangeReason] = useState(str("etaChangeReason"));
  const [estDevEffort, setEstDevEffort] = useState(str("estDevEffort"));
  const [estReleaseEffort, setEstReleaseEffort] = useState(str("estReleaseEffort"));
  const [actualDevEffort, setActualDevEffort] = useState(str("actualDevEffort"));
  const [actualReleaseEffort, setActualReleaseEffort] = useState(str("actualReleaseEffort"));
  const [originalEstimate, setOriginalEstimate] = useState(str("originalEstimate"));
  const [remaining, setRemaining] = useState(str("remaining"));
  const [completed, setCompleted] = useState(str("completed"));

  const isFormValid = useMemo(() => {
    if (isReviewer) return true;
    const needsDeployReason = deploymentType === "hybrid" || deploymentType === "manual";
    const needsVerticalOther = businessVertical === "other";
    const needsPlatformOther = platform === "other";
    return (
      title.trim() !== "" &&
      areaPath.trim() !== "" &&
      iteration.trim() !== "" &&
      deploymentType !== "" &&
      (!needsDeployReason || deploymentReasoning.trim() !== "") &&
      businessVertical !== "" &&
      (!needsVerticalOther || businessVerticalOther.trim() !== "") &&
      platform !== "" &&
      (!needsPlatformOther || platformOther.trim() !== "") &&
      eta.trim() !== "" &&
      useCases.some((uc) => uc.description.trim() !== "")
    );
  }, [isReviewer, title, areaPath, iteration, deploymentType, deploymentReasoning, businessVertical, businessVerticalOther, platform, platformOther, eta, useCases]);

  useEffect(() => { onValidChange?.(isFormValid); }, [isFormValid]);

  const baseTabs = ["Task Details", "Use Cases", "Deployment", "Related Work", "Business Info", "Delivery", "Efforts"];
  const tabs = isMinorOrBug
    ? ["Task Details", "Use Cases", "Deployment", "Related Work", "Minor/Bug Fix", "Business Info", "Delivery", "Efforts"]
    : baseTabs;

  const { focusKey } = useRevisionFocus();
  const [activeTab, setActiveTab] = useState(() => (focusKey && rrFormTabFor(focusKey)) || tabs[0]);

  useEffect(() => {
    (window as any).__rrFormGetData = () => ({ taskType: rrType, title, areaPath, iteration });
  });

  const flag = (key: string) =>
    isReviewer && onFlag ? (
      <FieldFlagButton fieldKey={key} flags={flags} onFlag={onFlag} />
    ) : <DevFlagMarker fieldKey={key} />;

  const [showValidation, setShowValidation] = useState(false);
  const aiValidation = useAIValidation(savedRR, "rr-team", "form");

  function getValidationFields(tab: string): FieldToValidate[] {
    switch (tab) {
      case "Task Details":
        return [
          { key: "title", label: "Title", kind: "text", value: title, minLength: 8 },
          { key: "areaPath", label: "Area Path", kind: "short", value: areaPath },
          { key: "iteration", label: "Iteration", kind: "short", value: iteration },
          { key: "userStoryId", label: "User Story ID", kind: "short", value: userStoryId, required: false },
          { key: "featureId", label: "Feature ID", kind: "short", value: featureId, required: false },
          { key: "taskId", label: "Task ID", kind: "short", value: taskId, required: false },
          { key: "useCaseNumber", label: isMinorOrBug ? "Parent Use Case" : "Use Case", kind: "short", value: useCaseNumber, required: false },
          ...(isMinorOrBug ? [] : [{ key: "arbNumber", label: "ARB Number", kind: "short" as const, value: arbNumber, required: false }]),
        ];

      case "Use Cases":
        return useCases.map((uc, idx) => ({
          key: `useCase-${idx}`,
          label: `Use Case ${idx + 1}`,
          kind: "text",
          value: uc.description,
          minLength: 15,
        }));

      case "Deployment": {
        const fields: FieldToValidate[] = [
          { key: "deploymentType", label: "Deployment Type", kind: "short", value: deploymentType },
        ];
        if (deploymentType === "hybrid" || deploymentType === "manual") {
          fields.push({ key: "deploymentReasoning", label: "Deployment Type Reasoning", kind: "text", value: deploymentReasoning, minLength: 15 });
        }
        return fields;
      }

      case "Related Work":
        return [
          { key: "relatedLinks", label: "Related Links", kind: "short", value: relatedLinks.some((l) => l.url.trim()) ? "present" : "", required: false },
          { key: "userStoryLinks", label: "Parent User Story Links", kind: "short", value: userStoryLinks.some((l) => l.workItemId.trim()) ? "present" : "", required: false },
          { key: "childTaskLinks", label: "Child Task Links", kind: "short", value: childTaskLinks.some((l) => l.workItemId.trim()) ? "present" : "", required: false },
        ];

      case "Minor/Bug Fix":
        return isMinorOrBug
          ? [
              { key: "parentReleaseNumber", label: "Parent Release Number", kind: "short", value: parentReleaseNumber },
              { key: "parentBusinessUseCase", label: "Parent Business Use Case", kind: "short", value: parentBusinessUseCase },
              { key: "topsReasoning", label: "Regularised by TOPS Reasoning", kind: "short", value: topsReasoning, required: false },
            ]
          : [];

      case "Business Info": {
        const fields: FieldToValidate[] = [
          { key: "businessVertical", label: "Business Vertical", kind: "short", value: businessVertical },
        ];
        if (businessVertical === "other") {
          fields.push({ key: "businessVerticalOther", label: "Other Business Vertical", kind: "short", value: businessVerticalOther });
        }
        fields.push({ key: "platform", label: "Platform", kind: "short", value: platform });
        if (platform === "other") {
          fields.push({ key: "platformOther", label: "Other Platform", kind: "short", value: platformOther });
        }
        return fields;
      }

      case "Delivery":
        return [
          { key: "eta", label: "ETA", kind: "short", value: eta },
          { key: "etaChangeReason", label: "ETA Change Reason", kind: "short", value: etaChangeReason, required: false },
          { key: "estDevEffort", label: "Estimated Developer Effort", kind: "short", value: estDevEffort, required: false },
          { key: "estReleaseEffort", label: "Estimated Release Team Effort", kind: "short", value: estReleaseEffort, required: false },
          { key: "actualDevEffort", label: "Actual Developer Effort", kind: "short", value: actualDevEffort, required: false },
          { key: "actualReleaseEffort", label: "Actual Release Team Effort", kind: "short", value: actualReleaseEffort, required: false },
        ];

      case "Efforts":
        return [
          { key: "originalEstimate", label: "Original Estimate", kind: "short", value: originalEstimate, required: false },
          { key: "remaining", label: "Remaining", kind: "short", value: remaining, required: false },
          { key: "completed", label: "Completed", kind: "short", value: completed, required: false },
        ];

      default:
        return [];
    }
  }

  function renderTabContent() {
    switch (activeTab) {
      case "Task Details":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Title" required flagButton={flag("title")}>
              <input type="text" className={inputClass} placeholder="Enter task title" value={title} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setTitle(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Area Path" required flagButton={flag("areaPath")}>
                <input type="text" className={inputClass} placeholder="e.g. Project\\Area" value={areaPath} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setAreaPath(e.target.value)} />
              </Field>
              <Field label="Iteration" required flagButton={flag("iteration")}>
                <input type="text" className={inputClass} placeholder="e.g. Sprint 24" value={iteration} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setIteration(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="User Story ID" flagButton={flag("userStoryId")}>
                <input type="text" className={inputClass} placeholder="Enter ID" value={userStoryId} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setUserStoryId(e.target.value)} />
              </Field>
              <Field label="Feature ID" flagButton={flag("featureId")}>
                <input type="text" className={inputClass} placeholder="Enter ID" value={featureId} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setFeatureId(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Task ID" flagButton={flag("taskId")}>
                <input type="text" className={inputClass} placeholder="Enter task ID" value={taskId} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setTaskId(e.target.value)} />
              </Field>
              <Field label={isMinorOrBug ? "Parent Use Case" : "Use Case"} required flagButton={flag("useCaseNumber")}>
                <DarkSelect value={useCaseNumber} onChange={(v) => { setUseCaseNumber(v); setArbNumber(""); }} readOnly={isReviewer}
                  placeholder={registryUseCases.length ? "Select a use case..." : "No use cases yet — create one under Identifiers"}
                  options={useCaseOptions} />
              </Field>
            </div>
            <div>
              <p className={`text-xs text-neutral-400 mb-2 ${font}`}>Team <span className="text-neutral-600">— at least one developer, lead and PDM are needed to submit</span></p>
              <TeamMembersEditor developers={team.developers} leads={team.leads} pdms={team.pdms} onChange={setTeam} readOnly={isReviewer} />
            </div>
            {!isMinorOrBug && (
              <div className="grid grid-cols-2 gap-4">
                <Field label="ARB Number" required flagButton={flag("arbNumber")}>
                  <DarkSelect value={arbNumber} onChange={setArbNumber} readOnly={isReviewer}
                    placeholder={registryARBs.length ? "Select an ARB..." : "No ARBs yet — create one under Identifiers"}
                    options={arbOptions} />
                </Field>
              </div>
            )}
          </div>
        );

      case "Use Cases":
        return (
          <div className="flex flex-col gap-3">
            <p className={`text-neutral-500 text-xs ${font} flex items-center gap-1`}>
              <Information size={12} />
              At least 1 business use case required (1..*)
            </p>
            {useCases.map((uc, idx) => (
              <div key={uc.id} className="flex gap-2 items-start">
                <div className="flex-1">
                  <label className={`block text-xs text-neutral-400 mb-1 ${font}`}>
                    Use Case {idx + 1}
                    {idx === 0 && <span className="text-red-400 ml-1">*</span>}
                    {flag(`useCase-${idx}`)}
                  </label>
                  <textarea
                    className={`${inputClass} resize-none`}
                    rows={2}
                    placeholder="Describe the business use case..."
                    value={uc.description}
                    readOnly={isReviewer}
                    onChange={isReviewer ? undefined : (e) => updateUseCase(uc.id, e.target.value)}
                  />
                </div>
                {!isReviewer && useCases.length > 1 && (
                  <button type="button" onClick={() => removeUseCase(uc.id)} className="mt-5 text-neutral-600 hover:text-red-400 transition-colors p-1 shrink-0">
                    <TrashCan size={14} />
                  </button>
                )}
              </div>
            ))}
            {!isReviewer && (
              <button type="button" onClick={addUseCase} className={`flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-200 transition-colors ${font} mt-1`}>
                <Add size={14} /> Add business use case
              </button>
            )}
          </div>
        );

      case "Deployment":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Deployment Type" required flagButton={flag("deploymentType")}>
              <div className={`flex gap-2 ${isReviewer ? "pointer-events-none" : ""}`}>
                {([ { value: "automated", label: "Automated" }, { value: "hybrid", label: "Hybrid" }, { value: "manual", label: "Manual" } ] as { value: DeploymentType; label: string }[]).map((opt) => (
                  <button key={opt.value} type="button" onClick={isReviewer ? undefined : () => setDeploymentType(opt.value)}
                    className={`px-4 py-2 rounded-lg text-sm ${font} border transition-colors ${deploymentType === opt.value ? "bg-blue-600 border-blue-500 text-white" : "bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-600"}`}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </Field>
            {(deploymentType === "hybrid" || deploymentType === "manual") && (
              <Field label="Deployment Type Reasoning" required hint="required for Hybrid/Manual" flagButton={flag("deploymentReasoning")}>
                <textarea className={`${inputClass} resize-none`} rows={3} placeholder="Explain why hybrid or manual deployment is required..."
                  value={deploymentReasoning} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setDeploymentReasoning(e.target.value)} />
              </Field>
            )}
          </div>
        );

      case "Related Work":
        return (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3">
              <p className={`text-neutral-500 text-[10px] uppercase tracking-wider ${font}`}>Add Link</p>
              {relatedLinks.map((link, idx) => (
                <div key={link.id} className="flex gap-2 items-start">
                  <input type="url" className={`${inputClass} flex-1`} placeholder={`Link URL ${idx + 1}`}
                    value={link.url} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setRelatedLinks((p) => p.map((l) => l.id === link.id ? { ...l, url: e.target.value } : l))} />
                  {!isReviewer && relatedLinks.length > 1 && (
                    <button type="button" onClick={() => removeRelatedLink(link.id)} className="mt-2 text-neutral-600 hover:text-red-400 transition-colors p-1 shrink-0">
                      <TrashCan size={14} />
                    </button>
                  )}
                </div>
              ))}
              {!isReviewer && (
                <button type="button" onClick={addRelatedLink} className={`flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-200 transition-colors ${font}`}>
                  <Link size={14} /> Add link
                </button>
              )}
            </div>

            <div className="border-t border-neutral-800" />

            <div className="flex flex-col gap-3">
              <p className={`text-neutral-500 text-[10px] uppercase tracking-wider ${font}`}>Add User Stories — Parent</p>
              {userStoryLinks.map((link, idx) => (
                <div key={link.id} className="flex gap-2 items-start">
                  <div className="flex-1 flex flex-col gap-2">
                    <input type="text" className={inputClass} placeholder={`Work item ID ${idx + 1}`}
                      value={link.workItemId} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setUserStoryLinks((p) => p.map((l) => l.id === link.id ? { ...l, workItemId: e.target.value } : l))} />
                    <input type="text" className={inputClass} placeholder="Comment (optional)"
                      value={link.comment} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setUserStoryLinks((p) => p.map((l) => l.id === link.id ? { ...l, comment: e.target.value } : l))} />
                  </div>
                  {!isReviewer && userStoryLinks.length > 1 && (
                    <button type="button" onClick={() => removeUserStoryLink(link.id)} className="mt-2 text-neutral-600 hover:text-red-400 transition-colors p-1 shrink-0">
                      <TrashCan size={14} />
                    </button>
                  )}
                </div>
              ))}
              {!isReviewer && (
                <button type="button" onClick={addUserStoryLink} className={`flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-200 transition-colors ${font}`}>
                  <Add size={14} /> Add user story link
                </button>
              )}
            </div>

            <div className="border-t border-neutral-800" />

            <div className="flex flex-col gap-3">
              <p className={`text-neutral-500 text-[10px] uppercase tracking-wider ${font}`}>Developer — Link Tasks to Parent (Add as Child)</p>
              {childTaskLinks.map((link, idx) => (
                <div key={link.id} className="flex gap-2 items-start">
                  <div className="flex-1 flex flex-col gap-2">
                    <input type="text" className={inputClass} placeholder={`Child task ID ${idx + 1}`}
                      value={link.workItemId} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setChildTaskLinks((p) => p.map((l) => l.id === link.id ? { ...l, workItemId: e.target.value } : l))} />
                    <input type="text" className={inputClass} placeholder="Comment (optional)"
                      value={link.comment} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setChildTaskLinks((p) => p.map((l) => l.id === link.id ? { ...l, comment: e.target.value } : l))} />
                  </div>
                  {!isReviewer && childTaskLinks.length > 1 && (
                    <button type="button" onClick={() => removeChildTaskLink(link.id)} className="mt-2 text-neutral-600 hover:text-red-400 transition-colors p-1 shrink-0">
                      <TrashCan size={14} />
                    </button>
                  )}
                </div>
              ))}
              {!isReviewer && (
                <button type="button" onClick={addChildTaskLink} className={`flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-200 transition-colors ${font}`}>
                  <Add size={14} /> Add child task link
                </button>
              )}
            </div>
          </div>
        );

      case "Minor/Bug Fix":
        return (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2 px-3 py-2 bg-amber-950/30 border border-amber-800/30 rounded-lg">
              <Information size={12} className="text-amber-400 shrink-0" />
              <p className={`text-amber-300 text-xs ${font}`}>These fields apply to Minor RR and Bug Fix task types only.</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Parent Release Number" required flagButton={flag("parentReleaseNumber")}>
                <input type="text" className={inputClass} placeholder="e.g. RR-2024-001" value={parentReleaseNumber} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setParentReleaseNumber(e.target.value)} />
              </Field>
              <Field label="Parent Business Use Case" required flagButton={flag("parentBusinessUseCase")}>
                <input type="text" className={inputClass} placeholder="e.g. BUC-001" value={parentBusinessUseCase} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setParentBusinessUseCase(e.target.value)} />
              </Field>
            </div>
            <RegularisedByTopsSection
              value={regularisedByTops}
              onChange={isReviewer ? () => {} : setRegularisedByTops}
              reasoning={topsReasoning}
              onReasoningChange={isReviewer ? () => {} : setTopsReasoning}
            />
          </div>
        );

      case "Business Info":
        return (
          <div className="flex flex-col gap-4">
            <Field label="Business Vertical" required flagButton={flag("businessVertical")}>
              <DarkSelect value={businessVertical} onChange={setBusinessVertical} placeholder="Select business vertical..." readOnly={isReviewer}
                options={[ { value: "retail", label: "Retail" }, { value: "corporate", label: "Corporate" }, { value: "institutional", label: "Institutional" }, { value: "wealth", label: "Wealth" }, { value: "insurance", label: "Insurance" }, { value: "other", label: "Other" } ]} />
            </Field>
            {businessVertical === "other" && (
              <Field label="Other Business Vertical" required flagButton={flag("businessVerticalOther")}>
                <input type="text" className={inputClass} placeholder="Specify business vertical" value={businessVerticalOther} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setBusinessVerticalOther(e.target.value)} />
              </Field>
            )}
            <Field label="Platform" required flagButton={flag("platform")}>
              <DarkSelect value={platform} onChange={setPlatform} placeholder="Select platform..." readOnly={isReviewer}
                options={[ { value: "web", label: "Web" }, { value: "mobile", label: "Mobile" }, { value: "api", label: "API" }, { value: "backend", label: "Backend" }, { value: "infrastructure", label: "Infrastructure" }, { value: "other", label: "Other" } ]} />
            </Field>
            {platform === "other" && (
              <Field label="Other Platform" required flagButton={flag("platformOther")}>
                <input type="text" className={inputClass} placeholder="Specify platform" value={platformOther} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setPlatformOther(e.target.value)} />
              </Field>
            )}
          </div>
        );

      case "Delivery":
        return (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4">
              <Field label="ETA" required flagButton={flag("eta")}>
                <input type="date" className={inputClass} value={eta} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setEta(e.target.value)} />
              </Field>
              <Field label="ETA Change Reason" flagButton={flag("etaChangeReason")}>
                <input type="text" className={inputClass} placeholder="Reason for ETA change" value={etaChangeReason} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setEtaChangeReason(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Estimated Developer Effort" hint="hours" flagButton={flag("estDevEffort")}>
                <input type="number" min="0" className={inputClass} placeholder="0" value={estDevEffort} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setEstDevEffort(e.target.value)} />
              </Field>
              <Field label="Estimated Release Team Effort" hint="hours" flagButton={flag("estReleaseEffort")}>
                <input type="number" min="0" className={inputClass} placeholder="0" value={estReleaseEffort} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setEstReleaseEffort(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Actual Developer Effort" hint="hours" flagButton={flag("actualDevEffort")}>
                <input type="number" min="0" className={inputClass} placeholder="0" value={actualDevEffort} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setActualDevEffort(e.target.value)} />
              </Field>
              <Field label="Actual Release Team Effort" hint="hours" flagButton={flag("actualReleaseEffort")}>
                <input type="number" min="0" className={inputClass} placeholder="0" value={actualReleaseEffort} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setActualReleaseEffort(e.target.value)} />
              </Field>
            </div>
          </div>
        );

      case "Efforts":
        return (
          <div className="grid grid-cols-3 gap-4">
            <Field label="Original Estimate" hint="hours" flagButton={flag("originalEstimate")}>
              <input type="number" min="0" className={inputClass} placeholder="0" value={originalEstimate} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setOriginalEstimate(e.target.value)} />
            </Field>
            <Field label="Remaining" hint="hours" flagButton={flag("remaining")}>
              <input type="number" min="0" className={inputClass} placeholder="0" value={remaining} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setRemaining(e.target.value)} />
            </Field>
            <Field label="Completed" hint="hours" flagButton={flag("completed")}>
              <input type="number" min="0" className={inputClass} placeholder="0" value={completed} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setCompleted(e.target.value)} />
            </Field>
          </div>
        );

      default:
        return null;
    }
  }

  const addUseCase = () => setUseCases((p) => [...p, { id: Date.now(), description: "" }]);
  const removeUseCase = (id: number) => setUseCases((p) => p.length > 1 ? p.filter((u) => u.id !== id) : p);
  const updateUseCase = (id: number, val: string) => setUseCases((p) => p.map((u) => u.id === id ? { ...u, description: val } : u));

  const addRelatedLink = () => setRelatedLinks((p) => [...p, { id: Date.now(), url: "", comment: "" }]);
  const removeRelatedLink = (id: number) => setRelatedLinks((p) => p.length > 1 ? p.filter((l) => l.id !== id) : p);

  const addUserStoryLink = () => setUserStoryLinks((p) => [...p, { id: Date.now(), workItemId: "", comment: "" }]);
  const removeUserStoryLink = (id: number) => setUserStoryLinks((p) => p.length > 1 ? p.filter((l) => l.id !== id) : p);

  const addChildTaskLink = () => setChildTaskLinks((p) => [...p, { id: Date.now(), workItemId: "", comment: "" }]);
  const removeChildTaskLink = (id: number) => setChildTaskLinks((p) => p.length > 1 ? p.filter((l) => l.id !== id) : p);

  const collectData = () => ({
    title, areaPath, iteration, userStoryId, featureId, taskId, arbNumber, useCaseNumber, team,
    useCases, deploymentType, deploymentReasoning,
    relatedLinks, userStoryLinks, childTaskLinks,
    parentReleaseNumber, parentBusinessUseCase, regularisedByTops, topsReasoning,
    businessVertical, businessVerticalOther, platform, platformOther,
    eta, etaChangeReason,
    estDevEffort, estReleaseEffort, actualDevEffort, actualReleaseEffort,
    originalEstimate, remaining, completed,
  });

  return (
    <div className="h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>
              {isReviewer ? `RR Form Review — ${actualRRId ?? ""}` : "New Work Item — Release Task"}
            </h1>
            <p className={`text-neutral-500 text-sm ${font}`}>
              {isReviewer
                ? `Reviewing submission by ${submitter ?? "—"} · flag incorrect fields before submitting your review`
                : "Fill in all required fields to create a new release task"}
            </p>
            {submitResult?.ok === false && (
              <p className={`text-red-400 text-[12px] mt-2 ${font}`}>
                Release form incomplete — still missing: {submitResult.missing.join(", ")}
              </p>
            )}
            {submitResult?.ok === true && (
              <p className={`text-green-400 text-[12px] mt-2 ${font}`}>
                Submitted — now {submitResult.displayId}, awaiting RR Team review.
              </p>
            )}
          </div>
          {!isReviewer && (
            <div className="flex items-center gap-2 shrink-0">
              <SaveButton onSave={() => onSave?.(collectData())} status={saveStatus} />
              <button
                onClick={() => onSubmitForReview?.(collectData())}
                disabled={!isFormValid || submitPending}
                className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors ${font} bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {submitPending ? "Submitting…" : "Submit to RR Team"}
              </button>
            </div>
          )}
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

        <div className="mb-6">
          <SectionTabs tabs={tabs} active={activeTab} onChange={setActiveTab} />
        </div>

        <div className={dividerClass} />

        {renderTabContent()}

        <div className="h-10" />
      </div>

      <AIValidationModal
        open={showValidation}
        onClose={() => setShowValidation(false)}
        checks={evaluateFields(getValidationFields(activeTab))}
        title={`AI Validation Results — ${activeTab}`}
        ai={aiValidation}
      />
    </div>
  );
}

// Maps RRFormInner's flat collectData() shape onto the structured PATCH /rrs/:id fields the
// backend actually persists.
function toGateFields(data: Record<string, unknown>) {
  const useCases = Array.isArray(data.useCases)
    ? (data.useCases as { description: string }[]).map((u) => u.description)
    : [];
  const relatedLinks = Array.isArray(data.relatedLinks)
    ? (data.relatedLinks as { url: string; comment: string }[])
        .filter((l) => l.url?.trim())
        .map((l) => ({ url: l.url.trim(), comment: l.comment?.trim() || undefined }))
    : [];
  const userStoryLinks = Array.isArray(data.userStoryLinks)
    ? (data.userStoryLinks as { workItemId: string; comment: string }[])
        .filter((l) => l.workItemId?.trim())
        .map((l) => ({ workItemId: l.workItemId.trim(), comment: l.comment?.trim() || undefined }))
    : [];
  const childTaskLinks = Array.isArray(data.childTaskLinks)
    ? (data.childTaskLinks as { workItemId: string; comment: string }[])
        .filter((l) => l.workItemId?.trim())
        .map((l) => ({ workItemId: l.workItemId.trim(), comment: l.comment?.trim() || undefined }))
    : [];
  // The 7 effort/estimate fields are number inputs but travel through React state as
  // strings (never parsed) — the app layer is responsible for the string→numeric
  // conversion (LAKEBASE_SCHEMA.md §1), done here rather than at the backend boundary.
  const num = (v: unknown) => (v === "" || v == null ? undefined : Number(v));
  return {
    title: data.title as string,
    area_path: data.areaPath as string,
    iteration: data.iteration as string,
    user_story_id: (data.userStoryId as string) || undefined,
    feature_id: (data.featureId as string) || undefined,
    task_id: (data.taskId as string) || undefined,
    // "" (not undefined) so choosing "— None —" actually clears the link on the server.
    arb_number: (data.arbNumber as string) ?? "",
    use_case_number: (data.useCaseNumber as string) ?? "",
    members: (() => {
      const t = (data.team ?? {}) as { developers?: string[]; leads?: string[]; pdms?: string[] };
      const clean = (a?: string[]) => (a ?? []).map((e) => e.trim()).filter(Boolean);
      const m = { developers: clean(t.developers), leads: clean(t.leads), pdms: clean(t.pdms) };
      // An all-empty team is "nothing entered", not "remove everyone" — never wipe members that
      // were set on the Dashboard just because this form hadn't loaded them yet.
      return m.developers.length || m.leads.length || m.pdms.length ? m : undefined;
    })(),
    deployment_type: (data.deploymentType as string) || undefined,
    deployment_reasoning: (data.deploymentReasoning as string) || undefined,
    business_vertical: (data.businessVertical as string) || undefined,
    platform: (data.platform as string) || undefined,
    eta: (data.eta as string) || undefined,
    eta_change_reason: (data.etaChangeReason as string) || undefined,
    use_cases: useCases,
    related_links: relatedLinks,
    user_story_links: userStoryLinks,
    child_task_links: childTaskLinks,
    parent_rr_display_id: (data.parentReleaseNumber as string) || undefined,
    parent_business_use_case: (data.parentBusinessUseCase as string) || undefined,
    regularised_by_tops: data.regularisedByTops as boolean,
    tops_reasoning: (data.topsReasoning as string) || undefined,
    est_dev_effort_hours: num(data.estDevEffort),
    est_release_effort_hours: num(data.estReleaseEffort),
    actual_dev_effort_hours: num(data.actualDevEffort),
    actual_release_effort_hours: num(data.actualReleaseEffort),
    original_estimate_hours: num(data.originalEstimate),
    remaining_hours: num(data.remaining),
    completed_hours: num(data.completed),
  };
}

// ─── Main export ──────────────────────────────────────────────────────────────
export function RRFormPage({
  onSubmit: _onSubmit,
  rrType = "normal",
  mode,
  rrId,
}: {
  onSubmit?: (data: RRSubmissionData) => void;
  rrType?: RRType;
  mode?: "reviewer";
  rrId?: string;
}) {
  // The page needs an RR to attach to before it can save anything. Reached without one
  // (e.g. from the sidebar with nothing already open), it offers a one-click "start" step
  // instead of silently discarding everything typed into it (the bug this replaces).
  const [createdId, setCreatedId] = useState<string | undefined>(undefined);
  const workingRRId = rrId ?? createdId;

  const { data: currentRR } = useRR(workingRRId ?? "");
  const updateRR = useUpdateRR();
  const createRR = useCreateRR();
  const submitRR = useSubmitRR();
  const [flags, setFlags] = useState<Record<string, string>>({});
  const flagCount = Object.values(flags).filter(Boolean).length;
  const [formValid, setFormValid] = useState(mode === "reviewer");
  const [submitResult, setSubmitResult] = useState<{ ok: true; displayId: string } | { ok: false; missing: string[] } | null>(null);

  function handleFlag(key: string, comment: string) {
    setFlags((f) => ({ ...f, [key]: comment }));
  }

  // Save and Submit both go through updateRR, so remember which one is in flight: Save must not
  // make the Submit button read "Submitting…".
  const [action, setAction] = useState<"save" | "submit" | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  function handleSave(data: Record<string, unknown>) {
    if (!workingRRId) return;
    setAction("save");
    updateRR.mutate({ id: workingRRId, ...toGateFields(data) }, { onSuccess: () => setSavedAt(new Date()) });
  }

  function handleSubmitForReview(data: Record<string, unknown>) {
    if (!workingRRId) return;
    setSubmitResult(null);
    setAction("submit");
    updateRR.mutate({ id: workingRRId, ...toGateFields(data) }, {
      onSuccess: () => {
        submitRR.mutate(workingRRId, {
          onSuccess: (updated) => setSubmitResult({ ok: true, displayId: updated.display_id ?? updated.id }),
          onError: (err) => {
            const missing = (err as Error & { details?: { missing?: string[] } }).details?.missing;
            setSubmitResult({ ok: false, missing: missing ?? [err.message] });
          },
        });
      },
    });
  }

  if (!workingRRId && mode !== "reviewer") {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 bg-[#000000]">
        <p className={`text-neutral-400 text-sm ${font}`}>Start a new release task to open the form.</p>
        <button
          onClick={() => createRR.mutate({ title: "Untitled RR", type: "Standard RR", status: "Pending" }, {
            onSuccess: (rr) => setCreatedId(rr.id),
          })}
          disabled={createRR.isPending}
          className={`px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 ${font}`}
        >
          {createRR.isPending ? "Starting…" : "Start Release Task"}
        </button>
      </div>
    );
  }

  // Reconstructs the flat shape RRFormInner's fields are seeded from (§15's structured
  // columns + rr_use_cases), replacing the old (always-empty) form_data round trip.
  const initialData: Record<string, unknown> | undefined = currentRR ? {
    title: currentRR.title,
    areaPath: currentRR.area_path ?? "",
    iteration: currentRR.iteration ?? "",
    userStoryId: currentRR.user_story_id ?? "",
    featureId: currentRR.feature_id ?? "",
    taskId: currentRR.task_id ?? "",
    arbNumber: currentRR.arb_number ?? "",
    useCaseNumber: currentRR.use_case_number ?? "",
    members: currentRR.members,
    useCases: currentRR.use_cases.map((u) => ({ id: parseInt(u.id.slice(0, 8), 16) || Date.now(), description: u.description })),
    deploymentType: currentRR.deployment_type ?? "",
    deploymentReasoning: currentRR.deployment_reasoning ?? "",
    relatedLinks: (currentRR.related_links ?? []).map((l) => ({ id: parseInt(l.id.slice(0, 8), 16) || Date.now(), url: l.url, comment: l.comment ?? "" })),
    userStoryLinks: (currentRR.user_story_links ?? []).map((l) => ({ id: parseInt(l.id.slice(0, 8), 16) || Date.now(), workItemId: l.work_item_id, comment: l.comment ?? "" })),
    childTaskLinks: (currentRR.child_task_links ?? []).map((l) => ({ id: parseInt(l.id.slice(0, 8), 16) || Date.now(), workItemId: l.work_item_id, comment: l.comment ?? "" })),
    parentReleaseNumber: currentRR.parent_rr_display_id ?? "",
    parentBusinessUseCase: currentRR.parent_business_use_case ?? "",
    regularisedByTops: currentRR.regularised_by_tops ?? false,
    topsReasoning: currentRR.tops_reasoning ?? "",
    businessVertical: currentRR.business_vertical ?? "",
    platform: currentRR.platform ?? "",
    eta: currentRR.eta ?? "",
    etaChangeReason: currentRR.eta_change_reason ?? "",
    estDevEffort: currentRR.est_dev_effort_hours?.toString() ?? "",
    estReleaseEffort: currentRR.est_release_effort_hours?.toString() ?? "",
    actualDevEffort: currentRR.actual_dev_effort_hours?.toString() ?? "",
    actualReleaseEffort: currentRR.actual_release_effort_hours?.toString() ?? "",
    originalEstimate: currentRR.original_estimate_hours?.toString() ?? "",
    remaining: currentRR.remaining_hours?.toString() ?? "",
    completed: currentRR.completed_hours?.toString() ?? "",
  } : undefined;

  return (
    <RRPageShell
      stages={RR_DOCUMENT_STAGES}
      summary={{ documentType: "RR Form", title: "Release Task" }}
      mode={mode}
      flagCount={flagCount}
      flags={flags}
      showRevisions={mode !== "reviewer"}
      rrId={workingRRId}
      submitDisabled={!formValid}
      hideSubmit={mode !== "reviewer"}
    >
      <RRFormInner
        // Remount when the fetch lands — field state is seeded from initialData
        // in useState initializers, so a same-key data arrival would be ignored
        key={currentRR ? workingRRId + "-loaded" : workingRRId ?? "new"}
        rrType={rrType}
        mode={mode}
        flags={flags}
        onFlag={handleFlag}
        onValidChange={setFormValid}
        actualRRId={currentRR?.display_id ?? currentRR?.id ?? workingRRId}
        savedRR={currentRR}
        submitter={currentRR?.created_by_name ?? currentRR?.created_by ?? undefined}
        initialData={initialData}
        onSave={mode !== "reviewer" ? handleSave : undefined}
        onSubmitForReview={mode !== "reviewer" ? handleSubmitForReview : undefined}
        submitPending={(action === "submit" && updateRR.isPending) || submitRR.isPending}
        saveStatus={{ pending: action === "save" && updateRR.isPending, error: action === "save" ? ((updateRR.error as Error | null)?.message ?? null) : null, savedAt }}
        submitResult={submitResult}
      />
    </RRPageShell>
  );
}
