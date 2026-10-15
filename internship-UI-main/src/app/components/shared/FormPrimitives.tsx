// FormPrimitives.tsx
// Shared presentational building blocks for all RR document forms.
// Import from here to avoid copy-pasting primitives across page files.

import { useState, useRef } from "react";
import { parseTableRows } from "./tableData";
import {
  Add,
  TrashCan,
  CloudUpload,
  CheckmarkFilled,
  Warning,
  ChevronUp,
  ChevronDown,
} from "@carbon/icons-react";
import { inputClass, labelClass, font, fontSemi } from "../../styles/tokens";

// ── Kanban approval card primitives (shared by Business + Impact approval pages) ─

export type KanbanStatus = "Approved" | "Reviewing" | "Pending";

export const KANBAN_STATUS_CONFIG: Record<KanbanStatus, { dot: string; header: string; headerText: string; card: string }> = {
  Approved:  { dot: "bg-green-400",   header: "bg-green-400/10 border-green-400/20",     headerText: "text-green-400",   card: "border-green-400/10 hover:border-green-400/25" },
  Reviewing: { dot: "bg-amber-400",   header: "bg-amber-400/10 border-amber-400/20",     headerText: "text-amber-400",   card: "border-amber-400/10 hover:border-amber-400/25" },
  Pending:   { dot: "bg-neutral-500", header: "bg-neutral-800/60 border-neutral-700/40", headerText: "text-neutral-400", card: "border-neutral-800 hover:border-neutral-700"   },
};

export function ModalFieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <label className={`block text-xs text-neutral-400 mb-1.5 ${font}`}>
      {label} {required && <span className="text-red-400">*</span>}
    </label>
  );
}

export function ModalListEditor({
  label,
  required = false,
  placeholder,
  items,
  inputValue,
  onInputChange,
  onAdd,
  onRemove,
}: {
  label: string;
  required?: boolean;
  placeholder: string;
  items: string[];
  inputValue: string;
  onInputChange: (v: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  return (
    <div>
      <ModalFieldLabel label={label} required={required} />
      <div className="flex gap-2">
        <input
          type="text"
          placeholder={placeholder}
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onAdd(); } }}
          className={`flex-1 bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
        />
        <button
          type="button"
          onClick={onAdd}
          disabled={!inputValue.trim()}
          className={`px-3 py-2 rounded-lg text-xs text-neutral-300 bg-neutral-800 border border-neutral-700 hover:bg-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${font}`}
        >
          Add
        </button>
      </div>
      {items.length > 0 && (
        <div className="mt-2 flex flex-col gap-1.5">
          {items.map((item, i) => (
            <div key={i} className="flex items-center justify-between bg-neutral-800/60 border border-neutral-700/50 rounded-lg px-2.5 py-1.5">
              <span className={`text-xs text-neutral-300 truncate ${font}`}>{item}</span>
              <button type="button" onClick={() => onRemove(i)} className="ml-2 text-neutral-600 hover:text-red-400 transition-colors shrink-0">
                <TrashCan size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Field wrapper ────────────────────────────────────────────────────────────

interface FieldProps {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
  flagButton?: React.ReactNode;
}

export function Field({ label, required, hint, children, flagButton }: FieldProps) {
  return (
    <div>
      <label className={labelClass}>
        {label}
        {required && <span className="text-red-400 ml-1">*</span>}
        {hint && <span className={`text-neutral-600 text-[10px] ml-1 ${font}`}>({hint})</span>}
        {flagButton}
      </label>
      {children}
    </div>
  );
}

// ─── Section header ───────────────────────────────────────────────────────────
// Renders as a collapsible toggle when onToggle is provided; static otherwise.

interface FormSectionHeaderProps {
  num: string;
  title: string;
  subtitle?: string;
  expanded?: boolean;
  onToggle?: () => void;
}

export function FormSectionHeader({
  num,
  title,
  subtitle,
  expanded,
  onToggle,
}: FormSectionHeaderProps) {
  const badge = (
    <span
      className={`w-6 h-6 rounded-md flex items-center justify-center text-white text-[11px] font-semibold ${fontSemi} shrink-0 bg-blue-600`}
    >
      {num}
    </span>
  );

  const heading = (
    <h2 className={`text-neutral-50 text-sm font-semibold ${fontSemi}`}>{title}</h2>
  );

  // Non-collapsible: mb-3 when no subtitle (spacer before divider), mb-1 when subtitle present
  const staticInnerMb = subtitle ? "mb-1" : "mb-3";

  return (
    <div className="mb-4">
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          className="w-full flex items-center justify-between group"
        >
          <div className="flex items-center gap-2 mb-1">
            {badge}
            {heading}
          </div>
          <span className="text-neutral-600 group-hover:text-neutral-400 transition-colors shrink-0">
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </span>
        </button>
      ) : (
        <div className={`flex items-center gap-2 ${staticInnerMb}`}>
          {badge}
          {heading}
        </div>
      )}
      {subtitle && (
        <p className={`text-[11px] text-neutral-500 ml-8 mb-3 ${font}`}>{subtitle}</p>
      )}
      <div className="h-px bg-neutral-800 w-full" />
    </div>
  );
}

// ─── Automated field ──────────────────────────────────────────────────────────
// Shows a read-only value that was populated by an automated system.
// When no value is provided, hint is shown in muted italic style.

interface AutomatedFieldProps {
  hint: string;
  value?: string;
  timestamp?: string;
}

export function AutomatedField({ hint, value, timestamp }: AutomatedFieldProps) {
  return (
    <div className="w-full bg-neutral-900/60 border border-neutral-800 rounded-lg px-3 py-2.5 flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5 min-w-0">
        <span
          className={`text-sm ${value ? "text-neutral-400" : "text-neutral-600 italic"} ${font} truncate`}
        >
          {value ?? hint}
        </span>
        {timestamp && (
          <span className={`text-[11px] text-neutral-600 ${font}`}>{timestamp}</span>
        )}
      </div>
      <span className={`text-[11px] font-medium px-2 py-0.5 rounded bg-green-900/40 text-green-400 shrink-0 ${font}`}>
        Automated
      </span>
    </div>
  );
}

// ─── Text area with optional character-count validation ───────────────────────

interface TextAreaProps {
  placeholder?: string;
  rows?: number;
  minChars?: number;
  defaultValue?: string;
  readOnly?: boolean;
  name?: string;
  onChange?: (v: string) => void;
}

export function TextArea({ placeholder, rows = 3, minChars, defaultValue, readOnly, name, onChange }: TextAreaProps) {
  const [v, setV] = useState(defaultValue ?? "");
  const count = v.replace(/\s/g, "").length;
  const met = minChars ? count >= minChars : true;

  return (
    <div>
      <textarea
        placeholder={placeholder}
        value={v}
        name={name}
        onChange={readOnly ? undefined : (e) => { setV(e.target.value); onChange?.(e.target.value); }}
        readOnly={readOnly}
        rows={rows}
        className={`${inputClass} resize-none ${readOnly ? "cursor-default opacity-80" : ""} ${
          minChars && v.length > 0 && !met ? "border-red-800 focus:border-red-600" : ""
        }`}
      />
      {minChars && (
        <div className="flex items-center justify-between mt-1 px-0.5">
          <span
            className={`text-[11px] ${font} flex items-center gap-1 ${
              met ? "text-neutral-600" : "text-red-500"
            }`}
          >
            {!met && v.length > 0 && <Warning size={11} />}
            {met ? `${count} chars (min ${minChars})` : `${count} / ${minChars} chars required`}
          </span>
          {met && v.length > 0 && <CheckmarkFilled size={12} className="text-green-400" />}
        </div>
      )}
    </div>
  );
}

// ─── Editable table ───────────────────────────────────────────────────────────

// `value` / `onChange` are optional: pass them and the table starts from the saved JSON rows and
// reports every edit back as JSON (see shared/tableData.ts); leave them off and it behaves as
// before — local state only — which is what the Minor RR and Bug Fix pages still rely on.
export function EditableTable({
  columns, readOnly, value, onChange,
}: { columns: string[]; readOnly?: boolean; value?: string; onChange?: (json: string) => void }) {
  const blankRow = () => Object.fromEntries(columns.map((c) => [c, ""]));
  const [rows, setRows] = useState<Record<string, string>[]>(() => parseTableRows(value, columns) ?? [blankRow()]);

  const commit = (next: Record<string, string>[]) => {
    setRows(next);
    onChange?.(JSON.stringify(next));
  };
  const update = (ri: number, col: string, val: string) =>
    commit(rows.map((r, i) => (i === ri ? { ...r, [col]: val } : r)));
  const addRow = () => commit([...rows, blankRow()]);
  const removeRow = (ri: number) => commit(rows.filter((_, i) => i !== ri));
  const empty = !rows.some((r) => Object.values(r).some((v) => v.trim()));

  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-800">
      <table className={`w-full text-[12px] ${font}`}>
        <thead>
          <tr className="border-b border-neutral-800 bg-neutral-900">
            {columns.map((c) => (
              <th key={c} className="px-3 py-2 text-left text-neutral-500 font-medium whitespace-nowrap">
                {c}
              </th>
            ))}
            {!readOnly && <th className="w-8" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr
              key={ri}
              className="border-b border-neutral-800 last:border-0 group hover:bg-neutral-900/60 transition-colors"
            >
              {columns.map((c) => (
                <td key={c} className="px-2 py-1">
                  <input
                    type="text"
                    value={row[c]}
                    onChange={readOnly ? undefined : (e) => update(ri, c, e.target.value)}
                    readOnly={readOnly}
                    className={`w-full bg-transparent border-none outline-none text-neutral-50 placeholder:text-neutral-700 py-1 min-w-[80px] text-sm ${readOnly ? "cursor-default opacity-80" : ""}`}
                  />
                </td>
              ))}
              {!readOnly && (
                <td className="px-2 py-1">
                  {rows.length > 1 && (
                    <button
                      onClick={() => removeRow(ri)}
                      className="opacity-0 group-hover:opacity-100 transition-opacity text-neutral-600 hover:text-red-400"
                    >
                      <TrashCan size={12} />
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {readOnly && empty && (
        <p className={`px-3 py-2 text-[12px] text-neutral-600 ${font}`}>Nothing entered by the author.</p>
      )}
      {!readOnly && (
        <button
          onClick={addRow}
          className={`flex items-center gap-1.5 px-3 py-2 text-[12px] text-neutral-500 hover:text-neutral-300 transition-colors w-full ${font}`}
        >
          <Add size={12} />
          Add row
        </button>
      )}
    </div>
  );
}

// ─── Upload zone ──────────────────────────────────────────────────────────────

export function UploadZone({ label, hint }: { label: string; hint: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  return (
    <div
      className="border border-dashed border-neutral-700 rounded-lg p-5 flex flex-col items-center gap-2 hover:border-neutral-500 transition-colors cursor-pointer bg-neutral-900/40"
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) setFileName(f.name);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && setFileName(e.target.files[0].name)}
      />
      <CloudUpload size={20} className="text-neutral-500" />
      {fileName ? (
        <p className={`text-[13px] text-neutral-300 ${font}`}>{fileName}</p>
      ) : (
        <>
          <p className={`text-[13px] text-blue-400 ${font}`}>{label}</p>
          <p className={`text-[11px] text-neutral-600 ${font}`}>{hint}</p>
        </>
      )}
      <button
        onClick={(e) => {
          e.stopPropagation();
          inputRef.current?.click();
        }}
        className={`mt-1 px-4 py-1.5 rounded-lg text-[12px] font-medium text-white ${font} bg-blue-600`}
      >
        Browse Files
      </button>
    </div>
  );
}

// ─── Screenshot upload card ───────────────────────────────────────────────────

export function ScreenshotCard({ label, hint }: { label: string; hint: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  return (
    <div className="border border-neutral-800 rounded-xl p-4 flex flex-col items-center gap-2 bg-neutral-900 hover:border-neutral-700 transition-colors">
      <div className="w-full aspect-video bg-neutral-800 rounded-lg flex items-center justify-center mb-1">
        {fileName ? (
          <CheckmarkFilled size={20} className="text-green-400" />
        ) : (
          <div className="w-8 h-8 bg-neutral-700 rounded" />
        )}
      </div>
      <p className={`text-[12px] font-medium text-neutral-50 ${font} text-center`}>{label}</p>
      <p className={`text-[11px] text-neutral-500 ${font} text-center`}>{hint}</p>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && setFileName(e.target.files[0].name)}
      />
      <button
        onClick={() => inputRef.current?.click()}
        className={`px-4 py-1.5 rounded-lg text-[12px] font-medium text-white ${font} bg-blue-600`}
      >
        Upload
      </button>
    </div>
  );
}

// ─── Section tabs ─────────────────────────────────────────────────────────────
// Pill-style horizontal tab bar for switching between form sections.

interface SectionTabsProps {
  tabs: string[];
  active: string;
  onChange: (tab: string) => void;
}

export function SectionTabs({ tabs, active, onChange }: SectionTabsProps) {
  return (
    <div className="flex items-center gap-0.5 bg-neutral-900 rounded-xl p-1 overflow-x-auto">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          onClick={() => onChange(tab)}
          className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors shrink-0 ${font} ${
            active === tab
              ? `bg-neutral-700 text-neutral-50 font-semibold ${fontSemi}`
              : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

// ─── "Regularised by TOPs?" toggle section ───────────────────────────────────

export function RegularisedByTopsSection({
  value,
  onChange,
  reasoning,
  onReasoningChange,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  reasoning: string;
  onReasoningChange: (v: string) => void;
}) {
  return (
    <div className="mt-6 pt-5 border-t border-neutral-800">
      <p className={`text-sm text-neutral-300 font-semibold mb-3 ${fontSemi}`}>
        Regularised by TOPs?
      </p>
      <div className="flex gap-2 mb-3">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`px-4 py-1.5 rounded-lg text-sm transition-colors ${font} ${
            value ? "bg-orange-700 text-white" : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
          }`}
        >
          Yes
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`px-4 py-1.5 rounded-lg text-sm transition-colors ${font} ${
            !value ? "bg-neutral-700 text-neutral-200" : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
          }`}
        >
          No
        </button>
      </div>
      {value && (
        <div className="flex flex-col gap-1.5">
          <label className={`text-xs text-neutral-500 ${font}`}>Reasoning (required)</label>
          <textarea
            rows={3}
            value={reasoning}
            onChange={(e) => onReasoningChange(e.target.value)}
            placeholder="Explain why this RR needs to be regularised by TOPs…"
            className={`w-full bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors resize-none ${font}`}
          />
          <p className={`text-[11px] text-orange-400 ${font}`}>
            ⓘ Approval order will change to: Privacy → TOPs → RR Team
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Completion progress bar ──────────────────────────────────────────────────

export function CompletionBar({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: "#2563eb" }}
        />
      </div>
      <span className={`text-[11px] text-neutral-400 shrink-0 ${font}`}>{pct}% complete</span>
    </div>
  );
}
