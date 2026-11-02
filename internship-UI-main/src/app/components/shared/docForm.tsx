import { useEffect, useState } from "react";
import { Add, TrashCan } from "@carbon/icons-react";
import { useRR, useUpdateRR, type ServerRR, type FieldMaskReport } from "../../../hooks/useRRs";
import { SAMPLE_FIELD_KEYS } from "../../../../shared/pii";
import { useAttachments } from "../../../hooks/useAttachments";
import { useDocumentContext } from "../../../hooks/useDocumentContext";
import { FieldFlagButton } from "../pages/FieldFlagButton";
import { DevFlagMarker } from "./revisionFocus";
import { TextArea, EditableTable } from "./FormPrimitives";
import { tableHasData } from "./tableData";
import { inputClass, labelClass, font } from "../../styles/tokens";

// Shared plumbing for the Minor RR and Bug Fix documents: load what the author saved, hold edits,
// save them (server: rr_document_sections via PATCH form_data), let reviewers flag fields — plus
// small input components bound to a field key. The Normal RR document has its own, larger copy of
// this wiring in RRDocumentFullPage.

export function useDocumentForm(rrId?: string, mode?: "reviewer") {
  const { data: currentRR } = useRR(rrId ?? "");
  const updateRR = useUpdateRR();
  const { data: files = [] } = useAttachments(rrId);
  const { data: ctx } = useDocumentContext(rrId);

  const [formData, setFormData] = useState<Record<string, string>>({});
  const [regularisedByTops, setRegularisedByTops] = useState(false);
  const [topsReasoning, setTopsReasoning] = useState("");
  const [flags, setFlags] = useState<Record<string, string>>({});
  const [loadedFor, setLoadedFor] = useState("");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [masked, setMasked] = useState<FieldMaskReport[]>([]);
  const [maskTick, setMaskTick] = useState(0);

  // The inputs read their starting value once, when they mount, so the form must not mount until the
  // saved content is in state. `loadedFor` flips in the same update and is part of the form's key.
  useEffect(() => {
    if (!currentRR) return;
    setFormData((currentRR.form_data ?? {}) as Record<string, string>);
    setRegularisedByTops(currentRR.regularised_by_tops ?? false);
    setTopsReasoning(currentRR.tops_reasoning ?? "");
    setLoadedFor(currentRR.id);
  }, [currentRR?.id]);

  const isReviewer = mode === "reviewer";
  const set = (k: string, v: string) => setFormData((p) => ({ ...p, [k]: v }));
  const setFlag = (k: string, comment: string) => setFlags((f) => ({ ...f, [k]: comment }));
  const save = () => {
    if (!rrId) return;
    setMasked([]);
    updateRR.mutate(
      { id: rrId, form_data: formData, regularised_by_tops: regularisedByTops, tops_reasoning: topsReasoning },
      {
        onSuccess: (updated) => {
          setSavedAt(new Date());
          const report = (updated.masking_report ?? []).filter((e) => e.count > 0 || e.kind === "unparsed");
          setMasked(report);
          // tables keep their own state, so hand them the masked values and remount them
          if (report.length) { setFormData((p) => applyMasked(p, updated)); setMaskTick((t) => t + 1); }
        },
      }
    );
  };
  const flag = (key: string) => (isReviewer ? <FieldFlagButton fieldKey={key} flags={flags} onFlag={setFlag} /> : <DevFlagMarker fieldKey={key} />);

  return {
    currentRR, ctx, attached: files.map((f) => f.field_key),
    formData, set, flags, flagCount: Object.values(flags).filter(Boolean).length, flag,
    loadedFor, isReviewer, bind: { formData, set, readOnly: isReviewer, tick: maskTick } as Bind,
    regularisedByTops, setRegularisedByTops, topsReasoning, setTopsReasoning, save,
    saveStatus: { pending: updateRR.isPending, error: (updateRR.error as Error | null)?.message ?? null, savedAt, masked } as SaveStatus,
  };
}

export interface SaveStatus { pending: boolean; error: string | null; savedAt: Date | null; masked?: FieldMaskReport[] }

/** The sample tables (and the server's masking summary) as the server stored them after masking. */
export function applyMasked(prev: Record<string, string>, updated: ServerRR): Record<string, string> {
  const next = { ...prev };
  const stored = (updated.form_data ?? {}) as Record<string, string>;
  for (const k of [...SAMPLE_FIELD_KEYS, "masking-report"]) if (typeof stored[k] === "string") next[k] = stored[k];
  return next;
}

/** "Masked 4 values before saving — customers.email (3), …" */
export function maskingSummary(report: FieldMaskReport[]): string {
  const total = report.reduce((n, e) => n + e.count, 0);
  const shown = report.filter((e) => e.kind !== "unparsed");
  const parts = shown.slice(0, 4).map((e) => `${e.table ? `${e.table}.` : ""}${e.column || "(no column)"} (${e.count})`);
  const bad = report.length - shown.length;
  return [
    total ? `Masked ${total} value${total === 1 ? "" : "s"} before saving — ${parts.join(", ")}${shown.length > 4 ? ", …" : ""}. The originals were not stored.` : "",
    bad ? `${bad} table${bad === 1 ? "" : "s"} couldn't be read, so ${bad === 1 ? "it was" : "they were"} saved unchecked.` : "",
  ].filter(Boolean).join(" ");
}

// Save used to give no sign it had done anything (it had — the content was stored), which read as "broken".
export function SaveButton({ onSave, status }: { onSave?: () => void; status?: SaveStatus }) {
  return (
    <div className="flex flex-col items-end gap-1.5 shrink-0">
    <div className="flex items-center gap-3">
      {status?.pending ? (
        <span className={`text-xs text-neutral-400 ${font}`}>Saving…</span>
      ) : status?.error ? (
        <span className={`text-xs text-red-400 max-w-[260px] ${font}`}>Couldn't save: {status.error}</span>
      ) : status?.savedAt ? (
        <span className={`text-xs text-green-500 ${font}`}>Saved ✓ {status.savedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
      ) : null}
      <button
        onClick={onSave}
        disabled={status?.pending}
        className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors ${font} bg-blue-600 hover:bg-blue-700 disabled:opacity-50`}
      >
        Save
      </button>
    </div>
    {!status?.pending && !!status?.masked?.length && (
      <p className={`text-[11px] text-amber-300 max-w-[380px] text-right ${font}`}>{maskingSummary(status.masked)}</p>
    )}
    </div>
  );
}

// Shown when a document page has no RR to save into, instead of letting Save silently do nothing.
export function NoRRBanner() {
  return (
    <div className={`mb-4 rounded-lg border border-amber-900 bg-amber-950/40 px-4 py-3 text-[13px] text-amber-300 ${font}`}>
      No RR is selected, so there is nothing to show or save here. Open the <span className="font-semibold">RR Dashboard</span>, pick the RR
      from the dropdown, then come back to this page.
    </div>
  );
}

export interface Bind {
  formData: Record<string, string>;
  set: (k: string, v: string) => void;
  readOnly: boolean;
  /** bumps when the server rewrote table values (masking), so tables re-read their value */
  tick?: number;
}

export function BText({ bind, k, rows = 3, placeholder, minChars }: { bind: Bind; k: string; rows?: number; placeholder?: string; minChars?: number }) {
  return (
    <TextArea
      placeholder={placeholder}
      rows={rows}
      minChars={minChars}
      defaultValue={bind.formData[k] ?? ""}
      readOnly={bind.readOnly}
      onChange={(v) => bind.set(k, v)}
    />
  );
}

export function BInput({ bind, k, placeholder }: { bind: Bind; k: string; placeholder?: string }) {
  return (
    <input
      type="text"
      className={`${inputClass} ${bind.readOnly ? "cursor-default opacity-80" : ""}`}
      placeholder={placeholder}
      defaultValue={bind.formData[k] ?? ""}
      readOnly={bind.readOnly}
      onChange={(e) => bind.set(k, e.target.value)}
    />
  );
}

export function BTable({ bind, k, columns }: { bind: Bind; k: string; columns: string[] }) {
  return <EditableTable columns={columns} readOnly={bind.readOnly} value={bind.formData[k]} onChange={(v) => bind.set(k, v)} />;
}

// An ordered list of steps, saved as a JSON array of strings under one key.
export function BSteps({ bind, k, label, placeholder }: { bind: Bind; k: string; label: string; placeholder?: string }) {
  const parse = (): string[] => {
    try {
      const v: unknown = JSON.parse(bind.formData[k] ?? "");
      if (Array.isArray(v) && v.length) return v.map((x) => String(x ?? ""));
    } catch { /* not saved yet */ }
    return [""];
  };
  const [steps, setSteps] = useState<string[]>(parse);
  const commit = (next: string[]) => { setSteps(next); bind.set(k, JSON.stringify(next)); };

  return (
    <div>
      <label className={labelClass}>{label}</label>
      <div className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <div key={i} className="flex gap-2 items-start">
            <span className={`text-neutral-600 text-xs mt-2.5 w-5 shrink-0 text-right ${font}`}>{i + 1}.</span>
            <textarea
              rows={2}
              className={`${inputClass} flex-1 resize-none ${bind.readOnly ? "cursor-default opacity-80" : ""}`}
              placeholder={placeholder ?? `Step ${i + 1}`}
              value={step}
              readOnly={bind.readOnly}
              onChange={(e) => commit(steps.map((s, idx) => (idx === i ? e.target.value : s)))}
            />
            {!bind.readOnly && steps.length > 1 && (
              <button type="button" onClick={() => commit(steps.filter((_, idx) => idx !== i))} className="mt-2 text-neutral-600 hover:text-red-400 transition-colors p-1 shrink-0">
                <TrashCan size={14} />
              </button>
            )}
          </div>
        ))}
        {!bind.readOnly && (
          <button type="button" onClick={() => commit([...steps, ""])} className={`flex items-center gap-1.5 text-sm text-neutral-400 hover:text-neutral-200 transition-colors ${font} mt-1`}>
            <Add size={14} /> Add step
          </button>
        )}
      </div>
    </div>
  );
}

/** True when a step list (JSON array of strings) has at least one non-empty step. */
export function stepsHaveContent(value: string | undefined): boolean {
  try {
    const v: unknown = JSON.parse(value ?? "");
    return Array.isArray(v) && v.some((x) => String(x ?? "").trim());
  } catch {
    return false;
  }
}

/** Share of the listed required fields that are filled, as a whole percentage. */
export function completionOf(
  formData: Record<string, string>,
  attached: string[],
  req: { text?: string[]; tables?: string[]; steps?: string[]; files?: string[] },
): number {
  const done = [
    ...(req.text ?? []).map((k) => !!formData[k]?.trim()),
    ...(req.tables ?? []).map((k) => tableHasData(formData[k])),
    ...(req.steps ?? []).map((k) => stepsHaveContent(formData[k])),
    ...(req.files ?? []).map((k) => attached.includes(k)),
  ];
  return done.length ? Math.round((done.filter(Boolean).length / done.length) * 100) : 0;
}
