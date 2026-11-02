// validation.ts
// Heuristic used by "Validate with AI" on the RR Form and RR Document review
// pages. Each page describes its own fields as FieldToValidate[]; this file
// just turns that into ValidationCheck[] for AIValidationModal to render.
//
// This is intentionally isolated so it's a one-function swap to call a real
// backend/LLM validation endpoint later — everything else (the button, the
// modal, the per-page field lists) stays the same.

import type { ValidationCheck, ValidationStatus } from "./AIValidationModal";

export type FieldKind =
  | "text"       // long-form prose — checked for emptiness AND for being "too short"
  | "short"      // an ID, date, choice, or number — checked only for emptiness
  | "table"      // an EditableTable — we can't inspect its rows from here, so
                 // it's reported as needing a manual look
  | "automated"  // a system-populated field (AutomatedField) — always passes
  | "upload"     // a file/image upload — flagged if nothing's been attached
  | "status";    // a pre-computed status (e.g. an execution step already marked done/failed)

export interface FieldToValidate {
  key: string;
  label: string;
  kind: FieldKind;
  value?: string;
  status?: ValidationStatus;
  /** Defaults to true. Set false for genuinely optional fields. */
  required?: boolean;
  /** For "text" fields only — below this length, it's flagged as too thin. Default 20. */
  minLength?: number;
}

function evaluateField(f: FieldToValidate): ValidationCheck {
  const required = f.required ?? true;

  if (f.kind === "status" && f.status) {
    const detail =
      f.status === "pass" ? "Complete." : f.status === "warning" ? "Still pending." : "Failed — needs attention.";
    return { id: f.key, label: f.label, detail, status: f.status };
  }

  if (f.kind === "automated") {
    return { id: f.key, label: f.label, detail: "Automatically populated and verified.", status: "pass" };
  }

  if (f.kind === "upload") {
    const attached = Boolean(f.value?.trim());
    return attached
      ? { id: f.key, label: f.label, detail: "File attached.", status: "pass" }
      : { id: f.key, label: f.label, detail: "No file uploaded yet.", status: required ? "warning" : "skipped" };
  }

  if (f.kind === "table") {
    const hasRows = Boolean(f.value?.trim());
    return hasRows
      ? { id: f.key, label: f.label, detail: "Rows present.", status: "pass" }
      : { id: f.key, label: f.label, detail: "No rows added yet — confirm this is intentional.", status: required ? "warning" : "skipped" };
  }

  const trimmed = (f.value ?? "").trim();

  if (f.kind === "short") {
    return trimmed
      ? { id: f.key, label: f.label, detail: "Provided.", status: "pass" }
      : { id: f.key, label: f.label, detail: required ? "Empty — this field is required." : "Not provided.", status: required ? "warning" : "skipped" };
  }

  // "text" — long-form prose
  const minLength = f.minLength ?? 20;
  if (!trimmed) {
    return { id: f.key, label: f.label, detail: required ? "This field is empty and required." : "Not provided.", status: required ? "warning" : "skipped" };
  }
  if (trimmed.length < minLength) {
    return { id: f.key, label: f.label, detail: "Looks a little thin — consider adding more detail.", status: "warning" };
  }
  return { id: f.key, label: f.label, detail: "Clear and complete.", status: "pass" };
}

export function evaluateFields(fields: FieldToValidate[]): ValidationCheck[] {
  return fields.map(evaluateField);
}
