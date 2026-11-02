// revisionFocus.tsx
// Carries "the reviewer flagged these fields" from the shell down to the form pages, so a developer
// sees which fields were sent back (and why) right where they edit them, and can be taken straight
// to one — from the Revisions list or from a notification.

import { createContext, useContext, useEffect, useRef } from "react";
import { WarningFilled } from "@carbon/icons-react";
import { font } from "../../styles/tokens";

interface RevisionFocus {
  /** field key -> the reviewer's comment, only while an RR is sent back to this developer */
  flagged: Record<string, string>;
  /** the field the developer was sent to */
  focusKey?: string;
}

const RevisionFocusContext = createContext<RevisionFocus>({ flagged: {} });
export const RevisionFocusProvider = RevisionFocusContext.Provider;
export const useRevisionFocus = () => useContext(RevisionFocusContext);

// A notification click happens before the RR's page has mounted, so the target waits here.
const pending = new Map<string, string>();
export const setPendingFocus = (rrId: string, key: string) => { pending.set(rrId, key); };
export const takePendingFocus = (rrId: string) => { const k = pending.get(rrId); pending.delete(rrId); return k; };

/** Shown beside a flagged field's label on the developer's form: the reviewer's comment, and the scroll target. */
export function DevFlagMarker({ fieldKey }: { fieldKey: string }) {
  const { flagged, focusKey } = useRevisionFocus();
  const ref = useRef<HTMLSpanElement>(null);
  const comment = flagged[fieldKey];
  const focused = focusKey === fieldKey;

  useEffect(() => {
    if (!comment || !focused) return;
    const label = ref.current?.closest("label")?.parentElement ?? ref.current;
    label?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [comment, focused]);

  if (!comment) return null;
  return (
    <span ref={ref} data-flag-key={fieldKey} className="ml-2 inline-flex items-center gap-1 align-middle">
      <WarningFilled size={12} className="text-red-400" />
      <span className={`text-[11px] normal-case px-1.5 py-0.5 rounded bg-red-500/10 border text-red-300 ${font} ${focused ? "border-red-400 animate-pulse" : "border-red-900/50"}`}>
        {comment}
      </span>
    </span>
  );
}

// Which tab / section holds a flagged field, so a page can open on it.
export function rrFormTabFor(key: string): string | undefined {
  if (key.startsWith("useCase-")) return "Use Cases";
  if (/^(deploymentType|deploymentReasoning)$/.test(key)) return "Deployment";
  if (/^(parentReleaseNumber|parentBusinessUseCase)$/.test(key)) return "Related Work";
  if (/^(businessVertical|platform)/.test(key)) return "Business Info";
  if (/^(eta|etaChangeReason)$/.test(key)) return "Delivery";
  if (/^(est|actual|original|remaining|completed)/.test(key)) return "Efforts";
  if (/^(title|areaPath|iteration|userStoryId|featureId|taskId|useCaseNumber|arbNumber)$/.test(key)) return "Task Details";
  return undefined;
}

export function docSectionFor(key: string): string | undefined {
  const prefixes: [string, string][] = [
    ["intro-", "introduction"], ["paths-", "data-paths"], ["tbl-", "table-information"], ["retention-", "table-information"],
    ["arb-", "table-information"], ["dfd-", "dfd"], ["dlv-", "delivery-checklist"], ["impact-", "impact"], ["sys-", "impact"],
    ["exec-", "execution-steps"], ["migration-", "execution-steps"], ["test-", "test-results"], ["infosec-", "infosec"],
  ];
  return prefixes.find(([p]) => key.startsWith(p))?.[1];
}
