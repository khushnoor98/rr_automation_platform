// RRFormPage.tsx
// "New Work Item — Release Task" form.
// Supports reviewer mode for the RR team: pre-filled, read-only, with field flagging.

import { useState, useRef, useEffect, useMemo } from "react";
import { Add, TrashCan, Link, Information, Renew } from "@carbon/icons-react";
import { Field, SectionTabs } from "../shared/FormPrimitives";
import { RRPageShell } from "../shared/RRPageShell";
import { DarkSelect } from "../shared/DarkSelect";
import type { SelectOption } from "../shared/DarkSelect";
import { FieldFlagButton } from "./FieldFlagButton";
import { AIValidationModal } from "../shared/AIValidationModal";
import { evaluateFields } from "../shared/validation";
import type { FieldToValidate } from "../shared/validation";
import { RR_DOCUMENT_STAGES } from "./RRApprovalTypes";
import type { RRType } from "../sidebar/types";
import { inputClass, dividerClass, font, fontSemi } from "../../styles/tokens";

import type { RRSubmissionData } from "../../types/rrTypes";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";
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
  submitter,
  initialData,
  onSave,
}: {
  rrType?: RRType;
  mode?: "reviewer";
  flags?: Record<string, string>;
  onFlag?: (key: string, comment: string) => void;
  onValidChange?: (valid: boolean) => void;
  actualRRId?: string;
  submitter?: string;
  initialData?: Record<string, unknown>;
  onSave?: (data: Record<string, unknown>) => void;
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
  const [regularisedCase, setRegularisedCase] = useState(str("regularisedCase"));
  const [regularisedByTops, setRegularisedByTops] = useState(str("regularisedByTops"));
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

  const [activeTab, setActiveTab] = useState(tabs[0]);

  useEffect(() => {
    (window as any).__rrFormGetData = () => ({ taskType: rrType, title, areaPath, iteration });
  });

  const flag = (key: string) =>
    isReviewer && onFlag ? (
      <FieldFlagButton fieldKey={key} flags={flags} onFlag={onFlag} />
    ) : null;

  const [showValidation, setShowValidation] = useState(false);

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
          { key: "arbNumber", label: "ARB Number", kind: "short", value: arbNumber, required: false },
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
              { key: "regularisedCase", label: "Regularised Case", kind: "short", value: regularisedCase, required: false },
              { key: "regularisedByTops", label: "Regularised by TOPS", kind: "short", value: regularisedByTops, required: false },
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
              <Field label="ARB Number" flagButton={flag("arbNumber")}>
                <input type="text" className={inputClass} placeholder="Enter ARB number" value={arbNumber} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setArbNumber(e.target.value)} />
              </Field>
            </div>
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
            <div className="grid grid-cols-2 gap-4">
              <Field label="Regularised Case" hint="optional" flagButton={flag("regularisedCase")}>
                <input type="text" className={inputClass} placeholder="Enter regularised case" value={regularisedCase} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setRegularisedCase(e.target.value)} />
              </Field>
              <Field label="Regularised by TOPS" hint="optional" flagButton={flag("regularisedByTops")}>
                <input type="text" className={inputClass} placeholder="Enter TOPS reference" value={regularisedByTops} readOnly={isReviewer} onChange={isReviewer ? undefined : (e) => setRegularisedByTops(e.target.value)} />
              </Field>
            </div>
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
    title, areaPath, iteration, userStoryId, featureId, taskId, arbNumber,
    useCases, deploymentType, deploymentReasoning,
    relatedLinks, userStoryLinks, childTaskLinks,
    parentReleaseNumber, parentBusinessUseCase, regularisedCase, regularisedByTops,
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
          </div>
          {!isReviewer && (
            <button
              onClick={() => onSave?.(collectData())}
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
      />
    </div>
  );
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
  const { data: currentRR } = useRR(rrId ?? "");
  const updateRR = useUpdateRR();
  const [flags, setFlags] = useState<Record<string, string>>({});
  const flagCount = Object.values(flags).filter(Boolean).length;
  const [formValid, setFormValid] = useState(mode === "reviewer");

  function handleFlag(key: string, comment: string) {
    setFlags((f) => ({ ...f, [key]: comment }));
  }

  function handleSave(data: Record<string, unknown>) {
    if (!rrId) return;
    updateRR.mutate({ id: rrId, form_data: data });
  }

  return (
    <RRPageShell
      stages={RR_DOCUMENT_STAGES}
      summary={{ documentType: "RR Form", title: "Release Task" }}
      mode={mode}
      flagCount={flagCount}
      flags={flags}
      showRevisions={mode !== "reviewer"}
      rrId={rrId}
      submitDisabled={!formValid}
    >
      <RRFormInner
        // Remount when the fetch lands — field state is seeded from initialData
        // in useState initializers, so a same-key data arrival would be ignored
        key={currentRR ? rrId + "-loaded" : rrId ?? "new"}
        rrType={rrType}
        mode={mode}
        flags={flags}
        onFlag={handleFlag}
        onValidChange={setFormValid}
        actualRRId={currentRR?.id ?? rrId}
        submitter={currentRR?.created_by ?? undefined}
        initialData={currentRR?.form_data}
        onSave={mode !== "reviewer" ? handleSave : undefined}
      />
    </RRPageShell>
  );
}
