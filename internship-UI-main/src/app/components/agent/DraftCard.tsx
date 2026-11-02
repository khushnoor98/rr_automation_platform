import { useState } from "react";
import { CheckmarkFilled, Edit } from "@carbon/icons-react";
import { inputClass } from "../../styles/tokens";
import type { DraftCard as DraftCardType, DraftField, RRSection } from "../../../lib/agentTypes";
import type { Skipped } from "../../../lib/agentToRR";

/** Where applying this card to the RR stands, and what was (or was not) saved. */
export interface ApplyState {
  status: "saving" | "saved" | "error";
  saved: { label: string; value: string }[];
  skipped: Skipped[];
  error?: string;
  /** What the changed fields held before, so the change can be undone (chat edits). */
  prev?: Record<string, unknown>;
  undone?: boolean;
  undoError?: string;
}

/** A row backed by the registry (use case, ARB): chosen from what exists, never typed or guessed by the AI. */
export interface PickerRow {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  hint?: string;
}

interface DraftCardProps {
  card: DraftCardType;
  index: number;
  onAccept: (section: RRSection) => void;
  onEdit: (section: RRSection, key: string, value: string) => void;
  apply?: ApplyState;
  onApply?: (section: RRSection) => void;
  /** Present only for the section under review: lets the user ask for a change in plain English. */
  onRevise?: (section: RRSection, text: string) => void;
  /** Registry rows shown in place of the agent's own ARB / use case text. */
  pickers?: PickerRow[];
  /** The agent is still working on the previous step; Accept waits, so two reviews never overlap. */
  busy?: boolean;
}

export function DraftCard({ card, index, onAccept, onEdit, apply, onApply, onRevise, pickers, busy = false }: DraftCardProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [reviseText, setReviseText] = useState("");

  function commitEdit(field: DraftField) {
    const val = editValues[field.key] ?? field.value;
    onEdit(card.section, field.key, val);
    setEditingKey(null);
  }

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 mb-3">
      {/* Header */}
      <div className="flex items-center gap-2.5 mb-3">
        <span className="w-6 h-6 rounded-full bg-neutral-800 text-neutral-400 text-[11px] flex items-center justify-center shrink-0 font-['Lexend:SemiBold',_sans-serif]">
          {String(index).padStart(2, "0")}
        </span>
        <span className="text-neutral-200 text-sm font-['Lexend:SemiBold',_sans-serif] flex-1">
          {card.title}
        </span>
        {card.confidence === "high" ? (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-900/40 text-green-400 border border-green-800/40">
            High
          </span>
        ) : (
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-900/40 text-amber-400 border border-amber-800/40">
            Check
          </span>
        )}
      </div>

      {/* Fields */}
      <div className="space-y-2 mb-4">
        {card.fields.filter((f) => !pickers?.some((p) => p.key === f.key)).map(field => (
          <div key={field.key} className="flex items-start gap-3">
            <span className="text-neutral-500 text-xs w-36 shrink-0 pt-0.5 font-['Lexend:Regular',_sans-serif]">
              {field.label}
            </span>
            {editingKey === field.key ? (
              <input
                className={`${inputClass} flex-1 py-1 text-xs`}
                value={editValues[field.key] ?? field.value}
                autoFocus
                onChange={e => setEditValues(v => ({ ...v, [field.key]: e.target.value }))}
                onBlur={() => commitEdit(field)}
                onKeyDown={e => e.key === "Enter" && commitEdit(field)}
              />
            ) : (
              <button
                className="group text-neutral-200 text-xs flex-1 flex items-center gap-1.5 text-left hover:text-neutral-100 transition-colors font-['Lexend:Regular',_sans-serif] disabled:cursor-default"
                onClick={() => !card.accepted && setEditingKey(field.key)}
                disabled={card.accepted}
                title={card.accepted ? undefined : "Click to edit"}
              >
                <span className="flex-1">{editValues[field.key] ?? field.value}</span>
                {!card.accepted && (
                  <Edit
                    size={14}
                    className="shrink-0 text-neutral-600 group-hover:text-neutral-300 transition-colors"
                  />
                )}
              </button>
            )}
          </div>
        ))}
        {pickers?.map((p) => (
          <div key={p.key} className="flex items-start gap-3">
            <span className="text-neutral-500 text-xs w-36 shrink-0 pt-1.5 font-['Lexend:Regular',_sans-serif]">{p.label}</span>
            {card.accepted ? (
              <span className="text-neutral-200 text-xs flex-1 pt-1.5">{p.options.find((o) => o.value === p.value)?.label ?? (p.value || "Not linked")}</span>
            ) : (
              <div className="flex-1 min-w-0">
                <select
                  className={`${inputClass} w-full py-1 text-xs`}
                  value={p.value}
                  disabled={p.disabled}
                  onChange={(e) => p.onChange(e.target.value)}
                >
                  <option value="">Not linked</option>
                  {p.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  {p.value && !p.options.some((o) => o.value === p.value) && <option value={p.value}>{p.value}</option>}
                </select>
                {p.hint && <p className="text-[11px] text-neutral-600 mt-1">{p.hint}</p>}
              </div>
            )}
          </div>
        ))}
      </div>

      {onRevise && !card.accepted && (
        <div className="flex gap-2 mb-3">
          <input
            className={`${inputClass} flex-1 py-1 text-xs`}
            placeholder="Ask for a change in plain English, e.g. push the ETA out a week"
            value={reviseText}
            onChange={(e) => setReviseText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && reviseText.trim()) { onRevise(card.section, reviseText.trim()); setReviseText(""); } }}
          />
          <button
            onClick={() => { if (reviseText.trim()) { onRevise(card.section, reviseText.trim()); setReviseText(""); } }}
            disabled={!reviseText.trim()}
            className="px-3 py-1 rounded-lg text-xs border border-neutral-700 text-neutral-300 hover:bg-neutral-800 disabled:opacity-40 transition-colors"
          >
            Ask
          </button>
        </div>
      )}

      {/* Result of applying to the RR */}
      {apply && apply.status !== "saving" && (apply.saved.length > 0 || apply.skipped.length > 0 || apply.error) && (
        <div className="mb-3 rounded-lg border border-neutral-800 bg-neutral-950 px-3 py-2 text-xs space-y-1">
          {apply.error && <p className="text-red-400">Couldn't save: {apply.error}</p>}
          {apply.saved.length > 0 && !apply.error && (
            <p className="text-green-400">Saved to the RR: {apply.saved.map((s) => `${s.label} = ${s.value}`).join(" · ")}</p>
          )}
          {apply.skipped.map((s) => (
            <p key={s.label} className="text-amber-400">Not saved: {s.label}. {s.reason}</p>
          ))}
        </div>
      )}

      {/* Footer */}
      <div className="flex justify-end items-center gap-3">
        {card.accepted && onApply && (
          <button
            onClick={() => onApply(card.section)}
            disabled={apply?.status === "saving"}
            className="px-3 py-1.5 rounded-lg text-xs border border-blue-500/40 text-blue-300 hover:bg-blue-500/10 disabled:opacity-50 transition-colors font-['Lexend:Regular',_sans-serif]"
          >
            {apply?.status === "saving" ? "Saving…" : apply?.status === "saved" ? "Apply again" : "Apply to RR"}
          </button>
        )}
        {card.accepted ? (
          <span className="flex items-center gap-1.5 text-xs text-green-400/80 font-['Lexend:Regular',_sans-serif]">
            <CheckmarkFilled size={14} />
            Accepted
          </span>
        ) : (
          <button
            onClick={() => onAccept(card.section)}
            disabled={busy}
            title={busy ? "Working on the previous step…" : undefined}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-blue-600 hover:bg-blue-500 text-white transition-colors font-['Lexend:Regular',_sans-serif] disabled:opacity-50 disabled:cursor-wait"
          >
            <CheckmarkFilled size={12} />
            {busy ? "Working…" : "Accept"}
          </button>
        )}
      </div>
    </div>
  );
}
