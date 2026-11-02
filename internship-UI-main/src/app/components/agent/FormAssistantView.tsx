// FormAssistantView — the side-by-side representation of the RR Assistant.
// Left: simplified, AI-fillable views of the RR pages (RR Form and RR
// Document, switchable) with blue AI-filled field indicators. Right: a
// conversational chat panel backed by the rr-agent /agents/chat endpoint.
//
// RR-SCOPED: every conversation belongs to exactly one RR. State is persisted
// per RR id (`rr_assistant_state:<rrId>`), so opening a different RR shows
// that RR's thread — never another RR's history. The panel header is an RR
// context bar (id, title, status, per-RR form progress, Switch RR).
//
// `extractFields()` below is a lightweight, dependency-free heuristic used
// only as a fallback when the agent service is unreachable.

import { useState, useRef, useEffect } from "react";
import {
  Ai,
  Renew,
  CheckmarkFilled,
  Close,
  Image as ImageIcon,
  Attachment,
  Microphone,
  SendAlt,
  Document,
  Edit,
  ChevronDown,
} from "@carbon/icons-react";
import { DarkSelect } from "../shared/DarkSelect";
import type { SelectOption } from "../shared/DarkSelect";
import { font, fontSemi } from "../../styles/tokens";
import { chatTurn, describeAgentError } from "../../../lib/rrAgentClient";
import type { AssistantPage } from "../../../lib/rrAgentClient";
import { useCreateApprovalRequest } from "../../../hooks/useApprovalRequests";
import { useUploadAttachment, newSharedKey, formatBytes, ACCEPTED_EXTENSIONS } from "../../../hooks/useAttachments";
import { useSendMessage } from "../../../hooks/useApprovals";
import { previousValues } from "../../../lib/rrUndo";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";
import { useARBs } from "../../../hooks/useRegistry";
import { planFromChat } from "../../../lib/agentToRR";
import type { ApplyState } from "./DraftCard";
import { DraftFlow } from "./DraftFlow";

// ─── Static option lists ────────────────────────────────────────────────────

const RR_CATEGORIES: SelectOption[] = [
  { value: "user-story", label: "User Story" },
  { value: "feature", label: "Feature" },
  { value: "bug-fix", label: "Bug Fix" },
  { value: "minor-change", label: "Minor Change" },
];

const BUSINESS_VERTICALS: SelectOption[] = [
  { value: "retail", label: "Retail" },
  { value: "corporate", label: "Corporate" },
  { value: "institutional", label: "Institutional" },
  { value: "wealth", label: "Wealth" },
  { value: "insurance", label: "Insurance" },
  { value: "other", label: "Other" },
];

const PLATFORMS: SelectOption[] = [
  { value: "web", label: "Web" },
  { value: "mobile", label: "Mobile" },
  { value: "api", label: "API" },
  { value: "backend", label: "Backend" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "other", label: "Other" },
];

const DEPLOYMENT_TYPES: SelectOption[] = [
  { value: "automated", label: "Automated" },
  { value: "hybrid", label: "Hybrid" },
  { value: "manual", label: "Manual" },
];

const PRIORITIES: SelectOption[] = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const STATUSES = ["Draft", "Submitted", "In Review", "Approved", "Rejected", "On Hold", "Completed"];

function labelFor(options: SelectOption[], value: string | undefined) {
  if (!value) return undefined;
  return options.find((o) => o.value === value)?.label ?? value;
}

// ─── Extracted-field types ──────────────────────────────────────────────────

interface ExtractedFields {
  // rr-form
  title?: string;
  businessVertical?: string;
  platform?: string;
  deploymentType?: string;
  priority?: string;
  featureId?: string;
  useCase?: string;
  arbNumber?: string;
  eta?: string;
  useCaseSummary?: string;
  // rr-document
  background?: string;
  objective?: string;
  sourcePath?: string;
  targetPath?: string;
  tables?: string;
  executionSteps?: string;
  testSummary?: string;
  // source-approval
  sourceTable?: string;
  sourceJustification?: string;
  // identifiers (user story + ARB)
  userStoryId?: string;
  storyDescription?: string;
  proposedSolution?: string;
  businessBenefit?: string;
  arbName?: string;
}

// Long-form fields render as a wrapped paragraph in the chat card instead of a
// compact label/value row.
const LONG_FORM_KEYS: (keyof ExtractedFields)[] = [
  "useCaseSummary",
  "background",
  "objective",
  "tables",
  "executionSteps",
  "testSummary",
  "sourceJustification",
  "storyDescription",
  "proposedSolution",
  "businessBenefit",
];

const EXTRACTABLE_KEYS: (keyof ExtractedFields)[] = [
  "title",
  "businessVertical",
  "platform",
  "deploymentType",
  "priority",
  "featureId",
  "useCase",
  "arbNumber",
  "eta",
  "useCaseSummary",
  "background",
  "objective",
  "sourcePath",
  "targetPath",
  "tables",
  "executionSteps",
  "testSummary",
  "sourceTable",
  "sourceJustification",
  "userStoryId",
  "storyDescription",
  "proposedSolution",
  "businessBenefit",
  "arbName",
];

const FIELD_META: Record<keyof ExtractedFields, { label: string; options?: SelectOption[] }> = {
  title: { label: "Title" },
  businessVertical: { label: "Business vertical", options: BUSINESS_VERTICALS },
  platform: { label: "Platform", options: PLATFORMS },
  deploymentType: { label: "Deployment type", options: DEPLOYMENT_TYPES },
  priority: { label: "Priority", options: PRIORITIES },
  featureId: { label: "Feature ID" },
  useCase: { label: "Use case" },
  arbNumber: { label: "ARB Number" },
  eta: { label: "ETA" },
  useCaseSummary: { label: "Use case summary" },
  background: { label: "Background" },
  objective: { label: "Objective" },
  sourcePath: { label: "Source path" },
  targetPath: { label: "Target path" },
  tables: { label: "Tables" },
  executionSteps: { label: "Execution steps" },
  testSummary: { label: "Test summary" },
  sourceTable: { label: "Table / path" },
  sourceJustification: { label: "Justification" },
  userStoryId: { label: "User Story ID" },
  storyDescription: { label: "Story description" },
  proposedSolution: { label: "Proposed solution" },
  businessBenefit: { label: "Business benefit" },
  arbName: { label: "ARB name" },
};

// ─── Heuristic extraction ───────────────────────────────────────────────────

function titleCase(s: string) {
  return s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function extractFields(raw: string): ExtractedFields {
  const text = raw.trim();
  const lower = text.toLowerCase();
  const result: ExtractedFields = {};

  const vertical = BUSINESS_VERTICALS.find((v) => lower.includes(v.value));
  if (vertical) result.businessVertical = vertical.value;

  const platform = PLATFORMS.find((p) => new RegExp(`\\b${p.value}\\b`, "i").test(text));
  if (platform) result.platform = platform.value;

  const deployment = DEPLOYMENT_TYPES.find((d) => lower.includes(d.value));
  if (deployment) result.deploymentType = deployment.value;

  const priority = PRIORITIES.find((p) => lower.includes(p.value));
  if (priority) result.priority = priority.value;

  const featureIdMatch = text.match(/\bFT-\d{2,6}\b/i);
  if (featureIdMatch) result.featureId = featureIdMatch[0].toUpperCase();

  const useCaseMatch = text.match(/\bUC-\d{2,6}\b/i);
  if (useCaseMatch) result.useCase = useCaseMatch[0].toUpperCase();

  // Title: prefer text after a "user story is / title is / feature is" lead-in,
  // otherwise fall back to the leading clause of the pasted text.
  let titleSource = text;
  const leadIn = text.match(/(?:user story is|title is|feature is)\s*[:\-]?\s*/i);
  if (leadIn) titleSource = text.slice((leadIn.index ?? 0) + leadIn[0].length);
  titleSource = titleSource.split(/[.,\n]/)[0]; // first clause
  titleSource = titleSource.replace(/["'()]/g, "").replace(/\s+/g, " ").trim();
  if (titleSource) {
    let title = titleCase(titleSource);
    if (vertical && !title.toLowerCase().includes(vertical.value)) {
      title = `${title} — ${vertical.label}`;
    }
    result.title = title;
  }

  return result;
}

function hasAnyField(f: ExtractedFields) {
  return EXTRACTABLE_KEYS.some((k) => Boolean(f[k]));
}

// The agent's free-text values ("Automated (CI/CD)", "Retail", "Databricks", ...)
// don't always exactly match our select option values — match loosely by substring
// so e.g. "Automated (CI/CD)" still resolves to the "automated" option.
function matchOption(options: SelectOption[], raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  return options.find((o) => lower.includes(o.value) || lower.includes(o.label.toLowerCase()))?.value;
}

// Coerces the agent's raw field values into ExtractedFields, resolving
// select-backed keys to their option values.
function mapAgentFields(raw: Record<string, string>): ExtractedFields {
  const result: ExtractedFields = {};
  for (const key of EXTRACTABLE_KEYS) {
    const value = raw[key]?.trim();
    if (!value) continue;
    const options = FIELD_META[key].options;
    result[key] = options ? matchOption(options, value) : value;
  }
  return result;
}

// ─── Chat message model ─────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: "assistant" | "user";
  text?: string;
  extracted?: ExtractedFields;
  page?: AssistantPage; // which page the extracted fields target
  filled?: boolean;
  /** Whether (and how) this message's fields were saved to the RR itself. */
  apply?: ApplyState;
  editing?: boolean;
  loading?: boolean;
  timestamp: string;
}

function now() {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

// ─── Persisted assistant state (per RR) ─────────────────────────────────────
// Each RR gets its own store: conversation, field values, and agent thread
// survive view switches, navigation, and reloads — and never bleed into
// another RR's thread. Cleared via the ✕ in the RR context bar.

type PaneId = "identifiers" | "rr-form" | "rr-document";

const PANE_LABELS: Record<PaneId, string> = {
  identifiers: "Identifiers",
  "rr-form": "RR Form",
  "rr-document": "RR Document",
};

// Guided workflow stages, in order. Which one is current is derived from state.
// Same order as the real process: link identifiers, fill and submit the form, then the document (which is where
// source and impact approvals are raised, as proof for checklist items 14 and 29).
const STAGES = ["Identifiers", "RR Form", "RR Doc"] as const;

interface PersistedState {
  threadId: string;
  messages: ChatMessage[];
  fields: Record<string, string>;
  aiFilled: string[];
  activePage: PaneId;
  sentApprovals: string[]; // source tables/paths already requested via the assistant
  draftAt?: number | null; // where in the thread the AI draft sits
}

const STORE_PREFIX = "rr_assistant_state";
const LEGACY_STORE_KEY = "rr_assistant_state"; // pre-scoping global store

function storeKey(rrId: string) {
  return `${STORE_PREFIX}:${rrId}`;
}

// The opening message depends on where the RR is, so it is chosen when shown, not when the thread was created:
// a draft is walked through its setup, a submitted RR is just edited.
const GREETING_PREFIX = "This thread is scoped to this RR";
function greetingText(rrStatus?: string): string {
  const base = `${GREETING_PREFIX}. Everything we draft here stays with it. `;
  return rrStatus && rrStatus !== "draft"
    ? `${base}This RR is already submitted, so tell me what to change (for example "change the ETA to 2027-12-15") and I'll update it.`
    : `${base}Tell me what to change, or paste a description of the release and I'll draft the RR Form for you card by card. For a new RR I'll guide you step by step: identifiers, the RR Form, then the RR Document (that's where source and impact approvals come in). To start, link your use case and ARB in the card below. I never make those numbers up.`;
}

function greetingMessage(_rrId: string): ChatMessage {
  return { id: uid(), role: "assistant", text: greetingText(), timestamp: now() };
}

function loadState(rrId: string): PersistedState {
  try {
    // Per-RR store; falls back to the legacy global store once (pre-scoping
    // installs) so an in-flight conversation isn't lost on upgrade.
    const raw = JSON.parse(
      localStorage.getItem(storeKey(rrId)) ?? localStorage.getItem(LEGACY_STORE_KEY) ?? "null"
    ) as PersistedState | null;
    if (raw?.threadId && Array.isArray(raw.messages) && raw.messages.length) {
      return {
        sentApprovals: [],
        ...raw,
        // Drop any in-flight "Thinking…" bubble persisted mid-request; old stores
        // may carry a pane id that no longer exists
        messages: raw.messages.filter((m) => !m.loading),
        activePage: (raw.activePage in PANE_LABELS ? raw.activePage : "rr-form") as PaneId,
      };
    }
  } catch {
    // corrupt store — start fresh
  }
  return {
    threadId: crypto.randomUUID(),
    messages: [greetingMessage(rrId)],
    fields: {},
    aiFilled: [],
    activePage: "rr-form",
    sentApprovals: [],
  };
}

// ─── RR status pill styling ─────────────────────────────────────────────────

const STATUS_PILL_CLS: Record<string, string> = {
  "In Review": "text-amber-400 bg-amber-500/10 border-amber-500/25",
  "In Progress": "text-amber-400 bg-amber-500/10 border-amber-500/25",
  Approved: "text-green-400 bg-green-500/10 border-green-500/25",
  Completed: "text-green-400 bg-green-500/10 border-green-500/25",
  Rejected: "text-red-400 bg-red-500/10 border-red-500/25",
  Submitted: "text-blue-400 bg-blue-500/10 border-blue-500/25",
};

function statusPillCls(status?: string) {
  return STATUS_PILL_CLS[status ?? ""] ?? "text-neutral-300 bg-neutral-900 border-neutral-700";
}

// ─── Form field wrapper (shows the blue "AI-filled" tag) ────────────────────

function FormField({
  label,
  required,
  aiFilled,
  children,
}: {
  label: string;
  required?: boolean;
  aiFilled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className={`block text-xs text-neutral-400 mb-1.5 ${font}`}>
        {label}
        {required && <span className="text-red-400 ml-1">*</span>}
      </label>
      {children}
      {aiFilled && (
        <div className="flex items-center gap-1 mt-1.5">
          <Renew size={11} className="text-blue-400" />
          <span className={`text-[11px] text-blue-400 ${font}`}>AI-filled — review before saving</span>
        </div>
      )}
    </div>
  );
}

function fieldInputClass(aiFilled?: boolean) {
  return `w-full rounded-lg px-3 py-2 text-sm outline-none transition-colors ${font} ${
    aiFilled
      ? "bg-blue-500/5 border border-blue-500/40 text-blue-100 focus:border-blue-400"
      : "bg-neutral-900 border border-neutral-800 text-neutral-50 placeholder:text-neutral-600 focus:border-neutral-600"
  }`;
}

// ─── Extracted-fields preview card (inside a chat bubble) ──────────────────

function ExtractedCard({
  message,
  onFill,
  onApply,
  onUndo,
  onToggleEdit,
  onEditValue,
}: {
  message: ChatMessage;
  onFill: (id: string) => void;
  onApply: (id: string) => void;
  onUndo: (id: string) => void;
  onToggleEdit: (id: string) => void;
  onEditValue: (id: string, key: keyof ExtractedFields, value: string) => void;
}) {
  const extracted = message.extracted ?? {};
  const present = EXTRACTABLE_KEYS.filter((k) => extracted[k]);

  return (
    <div className="mt-3 bg-neutral-950 border border-neutral-800 rounded-xl overflow-hidden">
      <div className="divide-y divide-neutral-800/80">
        {present.map((key) => {
          const meta = FIELD_META[key];
          const value = extracted[key] ?? "";
          const isLongForm = LONG_FORM_KEYS.includes(key);

          if (isLongForm) {
            return (
              <div key={key} className="px-3.5 py-2.5">
                <span className={`block text-[12px] text-neutral-500 mb-1 ${font}`}>{meta.label}</span>
                {message.editing ? (
                  <textarea
                    rows={3}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1.5 text-[12px] text-blue-200 outline-none focus:border-neutral-600 resize-none"
                    value={value}
                    onChange={(e) => onEditValue(message.id, key, e.target.value)}
                  />
                ) : (
                  <p className={`text-[12px] font-semibold text-blue-400 ${fontSemi} leading-relaxed`}>{value}</p>
                )}
              </div>
            );
          }

          return (
            <div key={key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <span className={`text-[12px] text-neutral-500 ${font}`}>{meta.label}</span>
              {message.editing ? (
                meta.options ? (
                  <div className="w-36">
                    <DarkSelect
                      value={value}
                      onChange={(v) => onEditValue(message.id, key, v)}
                      options={meta.options}
                    />
                  </div>
                ) : (
                  <input
                    className="w-36 bg-neutral-900 border border-neutral-800 rounded-lg px-2 py-1 text-[12px] text-right text-blue-300 outline-none focus:border-neutral-600"
                    value={value}
                    onChange={(e) => onEditValue(message.id, key, e.target.value)}
                  />
                )
              ) : (
                <span className={`text-[12px] font-semibold text-blue-400 ${fontSemi} truncate max-w-[180px] text-right`}>
                  {meta.options ? labelFor(meta.options, value) : value}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {message.apply && message.apply.status !== "saving" && (
        <div className="px-3.5 py-2 border-t border-neutral-800 text-[11px] space-y-1">
          {message.apply.error && <p className="text-red-400">Couldn't save: {message.apply.error}</p>}
          {message.apply.saved.length > 0 && !message.apply.error && (
            <p className="text-green-400">Saved to the RR: {message.apply.saved.map((s) => `${s.label} = ${s.value}`).join(" · ")}</p>
          )}
          {message.apply.skipped.map((s) => (
            <p key={s.label} className="text-amber-400">Not saved: {s.label}. {s.reason}</p>
          ))}
          {message.apply.undone && <p className="text-neutral-400">Undone: those fields are back to what they were before this change.</p>}
          {message.apply.undoError && <p className="text-red-400">Couldn't undo: {message.apply.undoError}</p>}
          {message.apply.saved.length > 0 && !message.apply.error && !message.apply.undone && message.apply.prev && (
            <button onClick={() => onUndo(message.id)} className={`mt-1 px-2.5 py-1 rounded-md border border-neutral-700 text-neutral-300 hover:text-red-300 hover:border-red-900 transition-colors ${font}`}>
              Undo this change
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 px-3 py-2.5 border-t border-neutral-800 bg-neutral-900/40">
        <button
          onClick={() => onFill(message.id)}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium text-white bg-blue-600 hover:bg-blue-500 transition-colors ${font}`}
        >
          {message.page === "source-approval" ? <SendAlt size={13} /> : <Document size={13} />}
          {message.page === "source-approval"
            ? message.filled ? "Sent" : "Send request"
            : message.filled
              ? "Filled"
              : message.page === "rr-document"
                ? "Fill document"
                : message.page === "identifiers"
                  ? "Fill identifiers"
                  : "Fill form"}
        </button>
        {(message.page === "rr-form" || message.page === "identifiers") && (
          <button
            onClick={() => onApply(message.id)}
            disabled={message.apply?.status === "saving"}
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] text-blue-300 border border-blue-500/40 hover:bg-blue-500/10 disabled:opacity-50 transition-colors ${font}`}
          >
            {message.apply?.status === "saving" ? "Saving…" : message.apply?.status === "saved" && !message.apply.undone ? "Apply again" : "Apply to RR"}
          </button>
        )}
        <button
          onClick={() => onToggleEdit(message.id)}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] text-neutral-300 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 transition-colors ${font}`}
        >
          <Edit size={13} />
          {message.editing ? "Done editing" : "Edit fields"}
        </button>
      </div>
    </div>
  );
}

// ─── RR Assistant chat panel ────────────────────────────────────────────────

interface RRMeta {
  rrId: string;
  /** The RR number people know it by (RR-2026-012); rrId is the internal id. */
  rrLabel?: string;
  rrTitle?: string;
  rrStatus?: string;
  rrType?: string;
}

function AssistantPanel({
  messages,
  onSend,
  onFill,
  onApply,
  onUndo,
  onToggleEdit,
  onEditValue,
  onReset,
  wide,
  stage,
  rrId,
  rrLabel,
  rrTitle,
  rrStatus,
  rrType,
  progressLabel,
  onSwitchRR,
  extra,
  extraAt,
  setup,
  draftSlotRef,
}: {
  messages: ChatMessage[];
  onSend: (text: string) => void | Promise<void>;
  onFill: (id: string) => void;
  onApply: (id: string) => void;
  onUndo: (id: string) => void;
  onToggleEdit: (id: string) => void;
  onEditValue: (id: string, key: keyof ExtractedFields, value: string) => void;
  onReset: () => void;
  wide?: boolean;
  stage: number;
  progressLabel: string;
  onSwitchRR?: () => void;
  /** The AI draft flow, rendered in the thread after the first `extraAt` messages (default: at the end); `open` is the composer's draft toggle. */
  extra?: React.ReactNode;
  extraAt?: number | null;
  /** Cards the assistant asks the user to fill (link the use case and ARB, team and setup), shown right under its greeting. */
  setup?: React.ReactNode;
  /** Where the AI draft shows its Discard control: next to the progress label in the top bar. */
  draftSlotRef?: (el: HTMLSpanElement | null) => void;
} & RRMeta) {
  const [draft, setDraft] = useState("");
  // A document shared here is saved against the RR in the database (not just in this thread), so the RR Team,
  // Privacy and TOPs can open it from the Files tab, and a note goes into the RR's shared chat.
  const upload = useUploadAttachment(rrId);
  const sendShared = useSendMessage();
  const picker = useRef<HTMLInputElement>(null);
  const [fileNote, setFileNote] = useState<{ ok: boolean; text: string } | null>(null);
  function share(file?: File) {
    if (!file) return;
    setFileNote(null);
    upload.mutate({ fieldKey: newSharedKey(), file }, {
      onSuccess: (att) => {
        setFileNote({ ok: true, text: `Saved ${att.file_name} (${formatBytes(att.size_bytes)}) to this RR. Reviewers can open it under Files.` });
        sendShared.mutate({ rrId, stageId: "rr-team", fromRole: "you", text: `📎 Shared a document: ${att.file_name} (open it under Files)` });
      },
      onError: (e) => setFileNote({ ok: false, text: (e as Error).message }),
    });
  }
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  function handleSend() {
    if (!draft.trim()) return;
    onSend(draft.trim());
    setDraft("");
  }

  const renderMessage = (m: ChatMessage) => (
          <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            <div className={`flex items-start gap-2 ${wide ? "max-w-[75%]" : "max-w-[300px]"} ${m.role === "user" ? "flex-row-reverse" : ""}`}>
              {m.role === "assistant" && (
                <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Ai size={12} className="text-white" />
                </div>
              )}
              <div
                className={`min-w-0 rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed break-words ${font} ${
                  m.role === "user"
                    ? "bg-blue-600 text-white rounded-tr-sm"
                    : "bg-neutral-900 text-neutral-200 border border-neutral-800 rounded-tl-sm"
                } ${m.loading ? "opacity-60 animate-pulse" : ""}`}
              >
                {m.role === "assistant" && m.text?.startsWith(GREETING_PREFIX) ? greetingText(rrStatus) : m.text}
                {m.extracted && hasAnyField(m.extracted) && (
                  <ExtractedCard message={m} onFill={onFill} onApply={onApply} onUndo={onUndo} onToggleEdit={onToggleEdit} onEditValue={onEditValue} />
                )}
              </div>
            </div>
            <span className="text-[10px] text-neutral-600 mt-1 px-1">{m.timestamp}</span>
          </div>
  );
  // the draft sits where it was started, so later messages land below it
  const splitAt = extra && extraAt != null ? Math.min(extraAt, messages.length) : messages.length;

  return (
    <div
      className={`shrink-0 bg-neutral-950 flex flex-col h-full ${
        wide ? "flex-1" : "w-[380px] border-l border-neutral-800"
      }`}
    >
      {/* ── RR context bar — this thread belongs to one RR ── */}
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-neutral-800 bg-blue-500/[0.04] shrink-0 min-w-0">
        <span
          title={rrLabel ? undefined : `Internal id ${rrId}. The RR number is issued once the RR Team passes the release form.`}
          className={`text-[12px] ${fontSemi} text-blue-300 bg-blue-500/10 border border-blue-500/35 rounded-md px-2 py-1 shrink-0 tracking-wide`}
        >
          {rrLabel ?? "No RR number yet"}
        </span>
        {rrTitle && (
          <span className={`text-[13px] text-neutral-200 font-medium truncate ${font} ${wide ? "max-w-[380px]" : "max-w-[120px]"}`}>
            {rrTitle}
          </span>
        )}
        {rrStatus && (
          <span className={`text-[11px] border rounded-full px-2.5 py-0.5 shrink-0 ${font} ${statusPillCls(rrStatus)}`}>
            {rrStatus}
          </span>
        )}
        {wide && rrType && (
          <span className={`text-[11px] text-neutral-400 border border-neutral-800 rounded-full px-2.5 py-0.5 shrink-0 ${font}`}>
            {rrType}
          </span>
        )}
        <div className="flex-1" />
        {wide && <span className="text-[12px] text-neutral-500 shrink-0">{progressLabel}</span>}
        <span ref={draftSlotRef} className="relative shrink-0 flex items-center" />
        {onSwitchRR && (
          <button
            onClick={onSwitchRR}
            className={`flex items-center gap-1.5 text-[12px] text-neutral-400 hover:text-neutral-200 border border-neutral-800 hover:border-neutral-600 rounded-lg px-2.5 py-1.5 transition-colors shrink-0 ${font}`}
          >
            Switch RR
            <ChevronDown size={12} />
          </button>
        )}
        <Close
          size={15}
          className="text-neutral-600 hover:text-neutral-300 cursor-pointer transition-colors shrink-0"
          aria-label="Clear this RR's conversation"
          onClick={onReset}
        />
      </div>

      {/* Workflow stepper (per-RR) */}
      <div className="flex items-center gap-1 px-4 py-2 border-b border-neutral-800 shrink-0 overflow-x-auto">
        {STAGES.map((label, i) => (
          <div key={label} className="flex items-center gap-1 shrink-0">
            {i > 0 && <span className="w-3 h-px bg-neutral-800" />}
            <span
              className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] ${font} ${
                i < stage
                  ? "text-green-400 bg-green-400/10"
                  : i === stage
                    ? "text-blue-300 bg-blue-500/15 border border-blue-500/30"
                    : "text-neutral-600 bg-neutral-900"
              }`}
            >
              {i < stage && <CheckmarkFilled size={10} />}
              {label}
            </span>
          </div>
        ))}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-4">
        {messages.slice(0, Math.min(1, splitAt)).map(renderMessage)}
        {setup}
        {messages.slice(Math.min(1, splitAt), splitAt).map(renderMessage)}
        {extra}
        {messages.slice(splitAt).map(renderMessage)}
      </div>

      {/* Composer */}
      <div className="border-t border-neutral-800 p-3 shrink-0">
        <textarea
          className={`w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2.5 text-[13px] text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-600 transition-colors resize-none ${font}`}
          rows={2}
          placeholder={`Message the assistant about ${rrLabel ?? "this RR"}…`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
        />
        {fileNote && <p className={`mt-2 text-[11px] ${fileNote.ok ? "text-green-400" : "text-red-400"} ${font}`}>{fileNote.text}</p>}
        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-3 text-neutral-600">
            <ImageIcon size={16} className="hover:text-neutral-300 cursor-pointer transition-colors" />
            <input ref={picker} type="file" accept={ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(",")} className="hidden" onChange={(e) => { share(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" onClick={() => picker.current?.click()} disabled={upload.isPending} title="Share a document with this RR (saved for reviewers)" className="hover:text-neutral-300 transition-colors disabled:opacity-40">
              <Attachment size={16} className={upload.isPending ? "animate-pulse" : ""} />
            </button>
            <Microphone size={16} className="hover:text-neutral-300 cursor-pointer transition-colors" />
          </div>
          <button
            onClick={handleSend}
            disabled={!draft.trim()}
            className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-500 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
          >
            <SendAlt size={14} className="text-white" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main view ───────────────────────────────────────────────────────────────

// NOTE: mount with key={rrId} (RRAgentPage does this) so switching RRs
// remounts the view and loads that RR's persisted thread.
export function FormAssistantView({
  chatOnly,
  rrId,
  rrLabel,
  rrTitle,
  rrStatus,
  rrType,
  onSwitchRR,
  setup,
  identifiersLinked,
  stillNeeded,
}: {
  chatOnly?: boolean;
  /** What the submit check still lacks (from /rrs/:id/gate), so the assistant can say what comes next. */
  stillNeeded?: string[];
  onSwitchRR?: () => void;
  setup?: React.ReactNode;
  /** The RR has its use case (and, for a Normal RR, its ARB) linked in the registry. */
  identifiersLinked?: boolean;
} & RRMeta) {
  // Initial state comes from this RR's localStorage store so the conversation,
  // filled fields, and agent thread survive view switches, navigation, and
  // reloads — scoped to this RR only.
  const [initial] = useState(() => loadState(rrId));
  const threadIdRef = useRef(initial.threadId);

  // Which AI-fillable page is shown in the left pane
  const [activePage, setActivePage] = useState<PaneId>(initial.activePage);

  const [status, setStatus] = useState("Draft");
  const [rrCategory, setRRCategory] = useState("user-story");

  // All AI-fillable field values (RR Form + RR Document), keyed by ExtractedFields keys
  const [fields, setFields] = useState<Record<string, string>>(initial.fields);
  const f = (key: keyof ExtractedFields) => fields[key] ?? "";

  // Tracks which fields were populated by the AI assistant, to render the blue tag/style
  const [aiFilled, setAIFilled] = useState<Set<string>>(new Set(initial.aiFilled));

  // User edits clear the AI-filled flag; AI fills go through setFields directly
  const setField = (key: keyof ExtractedFields, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    setAIFilled((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>(initial.messages);

  // Source approvals already requested through the assistant (kept so the agent does not re-request them)
  // where in the conversation the AI draft was started (null until it is)
  const [draftAt, setDraftAt] = useState<number | null>(initial.draftAt ?? null);
  // Set when the user sends a description of the release: the draft flow starts from it.
  const [draftRequest, setDraftRequest] = useState<{ n: number; text: string } | null>(null);
  // bumped to remount the draft component with nothing saved (clearing the conversation)
  const [draftEpoch, setDraftEpoch] = useState(0);
  const [draftSlot, setDraftSlot] = useState<HTMLElement | null>(null);

  const [sentApprovals, setSentApprovals] = useState<string[]>(initial.sentApprovals);

  const createApproval = useCreateApprovalRequest();
  const { data: savedRR } = useRR(rrId);
  const { data: arbs = [] } = useARBs();
  const updateRR = useUpdateRR();

  // The RR itself is the source of truth: whatever it already holds (saved from a draft, the RR Form or
  // an earlier Apply) fills the fields this conversation has not set, so the progress count is honest and
  // the agent is not asked to collect what is already there. Values the user typed here are never replaced.
  const savedFields: Record<string, string> = {
    title: savedRR && savedRR.title !== "Untitled RR" ? savedRR.title : "",
    businessVertical: savedRR?.business_vertical ?? "",
    platform: savedRR?.platform ?? "",
    deploymentType: savedRR?.deployment_type ?? "",
    eta: savedRR?.eta ?? "",
    featureId: savedRR?.feature_id ?? "",
    userStoryId: savedRR?.user_story_id ?? "",
    useCase: savedRR?.use_case_number ?? "",
    arbNumber: savedRR?.arb_number ?? "",
    useCaseSummary: savedRR?.use_cases?.[0]?.description ?? "",
  };
  const savedFieldsKey = JSON.stringify(savedFields);
  useEffect(() => {
    setFields((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const [k, v] of Object.entries(savedFields)) {
        if (v && !(prev[k] ?? "").trim()) { next[k] = v; changed = true; }
      }
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedFieldsKey]);

  // Write-through persistence, keyed by RR
  useEffect(() => {
    const state: PersistedState = {
      threadId: threadIdRef.current,
      messages,
      fields,
      aiFilled: [...aiFilled],
      activePage,
      sentApprovals,
      draftAt,
    };
    localStorage.setItem(storeKey(rrId), JSON.stringify(state));
  }, [messages, fields, aiFilled, activePage, sentApprovals, draftAt, rrId]);

  const REQUIRED_FORM_KEYS: (keyof ExtractedFields)[] = [
    "title",
    "businessVertical",
    "platform",
    "deploymentType",
    "eta",
    "useCaseSummary",
  ];
  const filledRequired = REQUIRED_FORM_KEYS.filter((k) => f(k).trim() !== "").length;
  const requiredFormFilled = filledRequired === REQUIRED_FORM_KEYS.length;
  const progressLabel = `Form ${filledRequired} / ${REQUIRED_FORM_KEYS.length} fields`;

  // First incomplete stage: Approvals → Identifiers → RR Form → RR Doc
  // An RR that has left draft is already past approvals, identifiers and the form: the user is editing it.
  const submitted = !!rrStatus && rrStatus !== "draft";
  const currentStage = submitted
    ? 2
    : !identifiersLinked ? 0 : !requiredFormFilled ? 1 : 2;

  // The cards fold quietly, so say what comes next when each one is completed (not on first load).
  const prevLinked = useRef(identifiersLinked);
  const setupPending = stillNeeded?.some((m) => /area path|iteration|developer|lead|pdm/i.test(m));
  const prevSetupPending = useRef(setupPending);
  useEffect(() => {
    const say = (text: string) => setMessages((m) => [...m, { id: uid(), role: "assistant", text, timestamp: now() }]);
    if (prevLinked.current === false && identifiersLinked === true) {
      say("Use case and ARB are linked. Next is the RR Form: tell me about the release (what it does, deployment type, platform, ETA) and I'll fill it in, or just paste a short description of the release here and I'll draft the form for you card by card. The Team and setup card below still needs your area path, iteration and team.");
    }
    prevLinked.current = identifiersLinked;
    if (prevSetupPending.current === true && setupPending === false) {
      say(stillNeeded && stillNeeded.length
        ? `Team and setup are saved. Still needed before you can submit: ${stillNeeded.join(", ")}. Tell me about the release and I'll fill those in, or paste a short description of the release here and I'll draft it card by card.`
        : "Team and setup are saved and the submit check is satisfied. Review the RR Form, then press Submit to RR Team there.");
    }
    prevSetupPending.current = setupPending;
  }, [identifiersLinked, setupPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a discard the brief is still in the thread with nothing under it, so say how to draft again.
  function afterDiscard() {
    setDraftAt(null);
    setDraftRequest(null);
    setMessages((m) => [...m, {
      id: uid(), role: "assistant", timestamp: now(),
      text: "Draft discarded. To draft again, send a description of the release (the same one is fine), or start a message with \"draft\".",
    }]);
  }

  // what the user already told the assistant, so a draft started later does not begin from nothing
  const chatContext = messages.filter((m) => m.role === "user" && m.text).slice(-12).map((m) => m.text).join("\n");

  function handleReset() {
    threadIdRef.current = crypto.randomUUID();
    setMessages([greetingMessage(rrId)]);
    try { localStorage.removeItem(`rr_assistant_draft:${rrId}`); } catch { /* nothing to remove */ }
    setDraftAt(null);
    setDraftRequest(null);
    setDraftEpoch((n) => n + 1);
    // Field values are kept — clearing the chat shouldn't wipe the user's work
  }

  async function handleSend(text: string) {
    const userMsg: ChatMessage = { id: uid(), role: "user", text, timestamp: now() };

    // A description of the release (or "draft …") on an RR that has not been submitted: draft the form from it,
    // card by card, instead of a single chat reply. Short messages and edits to a submitted RR stay plain chat.
    const isBrief = text.trim().split(/\s+/).length >= 18 || /^\s*(re)?draft\b/i.test(text);
    if (!submitted && isBrief && (draftAt == null || /^\s*(re)?draft\b/i.test(text))) {
      setMessages((m) => [...m, userMsg]);
      setDraftAt(messages.length + 1);
      setDraftRequest({ n: Date.now(), text });
      return;
    }
    const thinkingId = uid();
    const thinkingMsg: ChatMessage = {
      id: thinkingId,
      role: "assistant",
      text: "Thinking…",
      loading: true,
      timestamp: now(),
    };
    setMessages((m) => [...m, userMsg, thinkingMsg]);

    let reply: string;
    let extracted: ExtractedFields | undefined;
    let page: AssistantPage = activePage;

    try {
      const history = [...messages, userMsg]
        .filter((m) => m.text && !m.loading)
        .map((m) => ({ role: m.role, text: m.text! }));
      const snapshot = {
        ...Object.fromEntries(EXTRACTABLE_KEYS.map((k) => [k, f(k)])),
        sourceApprovalsRequested: sentApprovals.join(", "),
        currentStage: STAGES[currentStage],
        rrStatus: rrStatus ?? "",
        identifiersLinked: identifiersLinked ? "yes" : "no",
        rrId,
      };
      const turn = await chatTurn(threadIdRef.current, history, snapshot, activePage);
      reply = turn.reply;
      page = turn.page;
      const fromAgent = mapAgentFields(turn.fields);
      extracted = hasAnyField(fromAgent) ? fromAgent : undefined;
    } catch (err) {
      // Agent unreachable — degrade to the local heuristic so pasting details still works.
      const reason = describeAgentError(err);
      const local = extractFields(text);
      if (hasAnyField(local)) {
        extracted = local;
        page = "rr-form";
        reply = `I couldn't reach the RR Agent service (${reason}), so here's a quick local extraction instead — review it before filling the form.`;
      } else {
        reply = `I couldn't reach the RR Agent service (${reason}). Once it's back I can chat, guide you through the RR process, and fill your pages.`;
      }
    }

    setMessages((msgs) =>
      msgs.map((m) =>
        m.id === thinkingId ? { ...m, loading: false, text: reply, extracted, page } : m
      )
    );
  }

  function handleFill(id: string) {
    const msg = messages.find((m) => m.id === id);
    if (!msg?.extracted || msg.filled) return;

    if (msg.page === "source-approval") {
      // Creates real source-access requests (one per table) — same backend as
      // the Source Approval page.
      const paths = (msg.extracted.sourceTable ?? "")
        .split(/[,\n]/)
        .map((p) => p.trim())
        .filter(Boolean);
      for (const path of paths) {
        createApproval.mutate(
          {
            type: "source",
            rr_id: rrId,   // without it the request never reaches this RR's document
            path,
            owner: "Unknown",
            status: "Pending",
            requestSent: true,
            justification: msg.extracted.sourceJustification ?? "",
          },
          {
            onSuccess: () => {
              setSentApprovals((prev) => (prev.includes(path) ? prev : [...prev, path]));
              setMessages((msgs) => [
                ...msgs,
                {
                  id: uid(),
                  role: "assistant",
                  text: `Request sent for ${path} — track it under Approvals → Source Approval.`,
                  timestamp: now(),
                },
              ]);
            },
            onError: (err) =>
              setMessages((msgs) => [
                ...msgs,
                {
                  id: uid(),
                  role: "assistant",
                  text: `I couldn't send the request for ${path} (${err instanceof Error ? err.message : "unknown error"}) — try again, or submit it from Approvals → Source Approval.`,
                  timestamp: now(),
                },
              ]),
          }
        );
      }
    } else {
      const filledKeys = EXTRACTABLE_KEYS.filter((k) => msg.extracted![k]);
      const nextFields = {
        ...fields,
        ...Object.fromEntries(filledKeys.map((k) => [k, msg.extracted![k]!])),
      };
      setFields(nextFields);
      setAIFilled((prev) => new Set([...prev, ...filledKeys]));
      if (msg.page && msg.page in PANE_LABELS) setActivePage(msg.page as PaneId);
    }

    setMessages((msgs) => msgs.map((m) => (m.id === id ? { ...m, filled: true, editing: false } : m)));
  }

  // Saves what the chat extracted into the real RR, through the same PATCH the forms use.
  function handleApply(id: string) {
    const msg = messages.find((m) => m.id === id);
    if (!msg?.extracted) return;
    const setApply = (apply: ApplyState) => setMessages((msgs) => msgs.map((m) => (m.id === id ? { ...m, apply } : m)));
    const plan = planFromChat(msg.page, msg.extracted as Record<string, string | undefined>, {
      brief: messages.filter((m) => m.role === "user").map((m) => m.text ?? "").join("\n"),
      existingUseCases: (savedRR?.use_cases ?? []).map((u) => u.description),
      knownArbs: arbs.map((a) => a.arb_number),
    });
    if (Object.keys(plan.patch).length === 0) {
      setApply({ status: "saved", saved: [], skipped: plan.skipped.length ? plan.skipped : [{ label: "Nothing", reason: "none of these fields can be saved to the RR yet" }] });
      return;
    }
    // what these fields hold now, kept so the change can be undone; a second Apply keeps the first (original) values
    const prev = { ...previousValues(savedRR, Object.keys(plan.patch)), ...(msg.apply?.undone ? {} : msg.apply?.prev ?? {}) };
    setApply({ status: "saving", saved: [], skipped: [] });
    updateRR.mutate({ id: rrId, ...plan.patch } as Parameters<typeof updateRR.mutate>[0], {
      onSuccess: () => setApply({ status: "saved", saved: plan.saved, skipped: plan.skipped, prev }),
      onError: (err) => setApply({ status: "error", saved: [], skipped: plan.skipped, error: (err as Error).message }),
    });
  }

  // Puts the fields a chat change touched back to what they held before it.
  function handleUndo(id: string) {
    const msg = messages.find((m) => m.id === id);
    const prev = msg?.apply?.prev;
    if (!msg?.apply || !prev || Object.keys(prev).length === 0) return;
    const keep = msg.apply;
    const setApply = (apply: ApplyState) => setMessages((msgs) => msgs.map((m) => (m.id === id ? { ...m, apply } : m)));
    updateRR.mutate({ id: rrId, ...prev } as Parameters<typeof updateRR.mutate>[0], {
      onSuccess: () => setApply({ status: "saved", saved: [], skipped: [], undone: true }),
      onError: (err) => setApply({ ...keep, undoError: (err as Error).message }),
    });
  }

  function handleToggleEdit(id: string) {
    setMessages((msgs) => msgs.map((m) => (m.id === id ? { ...m, editing: !m.editing } : m)));
  }

  function handleEditValue(id: string, key: keyof ExtractedFields, value: string) {
    setMessages((msgs) =>
      msgs.map((m) => (m.id === id && m.extracted ? { ...m, extracted: { ...m.extracted, [key]: value } } : m))
    );
  }

  // Chat representation: same conversation and state, no page pane
  if (chatOnly) {
    return (
      <div className={`flex-1 flex overflow-hidden bg-black ${font}`}>
        <AssistantPanel
          wide
          setup={setup}
          draftSlotRef={setDraftSlot}
          extra={<DraftFlow key={draftEpoch} rrId={rrId} wide controlsSlot={draftSlot} chatContext={chatContext} request={draftRequest} onDiscard={afterDiscard} />}
          extraAt={draftAt}
          stage={currentStage}
          rrId={rrId}
          rrLabel={rrLabel}
          rrTitle={rrTitle}
          rrStatus={rrStatus}
          rrType={rrType}
          progressLabel={progressLabel}
          onSwitchRR={onSwitchRR}
          messages={messages}
          onSend={handleSend}
          onFill={handleFill}
          onApply={handleApply}
          onUndo={handleUndo}
          onToggleEdit={handleToggleEdit}
          onEditValue={handleEditValue}
          onReset={handleReset}
        />
      </div>
    );
  }

  return (
    <div className={`flex-1 flex overflow-hidden bg-black ${font}`}>
      {/* ── AI-fillable pages ── */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-8 py-8">
          {/* Page switcher */}
          <div className="inline-flex items-center rounded-lg border border-neutral-800 p-0.5 mb-5">
            {(Object.keys(PANE_LABELS) as PaneId[]).map((p) => (
              <button
                key={p}
                onClick={() => setActivePage(p)}
                className={`px-3 py-1.5 rounded-md text-sm transition-colors ${font} ${
                  activePage === p ? "bg-neutral-800 text-neutral-100" : "text-neutral-500 hover:text-neutral-300"
                }`}
              >
                {PANE_LABELS[p]}
              </button>
            ))}
          </div>

          {activePage === "rr-form" ? (
          <>
          {/* Title row */}
          <div className="flex items-center justify-between mb-1">
            <h1 className={`text-neutral-50 text-2xl ${fontSemi}`}>RR Form</h1>
            <span className="px-3 py-1 rounded-full text-[12px] text-neutral-300 border border-neutral-700 bg-neutral-900">
              {status}
            </span>
          </div>
          <p className="text-neutral-500 text-sm mb-5">Review AI-filled fields and save</p>

          {/* AI banner */}
          <div className="flex items-center justify-between gap-3 bg-blue-500/5 border border-blue-500/20 rounded-xl px-4 py-3 mb-6">
            <div className="flex items-center gap-2 min-w-0">
              <Renew size={14} className="text-blue-400 shrink-0" />
              <p className="text-blue-300 text-[13px] truncate">
                Fields marked in blue were pre-filled by the AI agent — review before saving
              </p>
            </div>
            <span
              className={`flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium ${font} ${
                requiredFormFilled ? "bg-green-500/10 text-green-400" : "bg-neutral-800 text-neutral-400"
              }`}
            >
              <CheckmarkFilled size={12} />
              {requiredFormFilled ? "Valid" : "Incomplete"}
            </span>
          </div>

          {/* Status pills */}
          <div className="mb-6">
            <label className={`block text-xs text-neutral-400 mb-2 ${font}`}>Status</label>
            <div className="flex flex-wrap gap-2">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  onClick={() => setStatus(s)}
                  className={`px-3.5 py-1.5 rounded-full text-[12px] transition-colors ${font} ${
                    status === s
                      ? "border border-neutral-400 text-neutral-50"
                      : "border border-neutral-800 text-neutral-500 hover:border-neutral-700 hover:text-neutral-300"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Fields */}
          <div className="flex flex-col gap-5">
            <FormField label="RR Category" required>
              <DarkSelect value={rrCategory} onChange={setRRCategory} options={RR_CATEGORIES} />
            </FormField>

            <FormField label="Title" required aiFilled={aiFilled.has("title")}>
              <input
                className={fieldInputClass(aiFilled.has("title"))}
                placeholder="Enter a short, descriptive title"
                value={f("title")}
                onChange={(e) => setField("title", e.target.value)}
              />
            </FormField>

            <div className="grid grid-cols-2 gap-4">
              <FormField label="Feature ID" aiFilled={aiFilled.has("featureId")}>
                <input
                  className={fieldInputClass(aiFilled.has("featureId"))}
                  placeholder="e.g. FT-2291"
                  value={f("featureId")}
                  onChange={(e) => setField("featureId", e.target.value)}
                />
              </FormField>
              <FormField label="Use Case" aiFilled={aiFilled.has("useCase")}>
                <input
                  className={fieldInputClass(aiFilled.has("useCase"))}
                  placeholder="e.g. UC-884"
                  value={f("useCase")}
                  onChange={(e) => setField("useCase", e.target.value)}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField label="Business Vertical" required aiFilled={aiFilled.has("businessVertical")}>
                <DarkSelect
                  value={f("businessVertical")}
                  onChange={(v) => setField("businessVertical", v)}
                  options={BUSINESS_VERTICALS}
                  placeholder="Select..."
                />
              </FormField>
              <FormField label="Platform" required aiFilled={aiFilled.has("platform")}>
                <DarkSelect
                  value={f("platform")}
                  onChange={(v) => setField("platform", v)}
                  options={PLATFORMS}
                  placeholder="Select..."
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField label="Deployment Type" required aiFilled={aiFilled.has("deploymentType")}>
                <DarkSelect
                  value={f("deploymentType")}
                  onChange={(v) => setField("deploymentType", v)}
                  options={DEPLOYMENT_TYPES}
                  placeholder="Select..."
                />
              </FormField>
              <FormField label="Priority" required aiFilled={aiFilled.has("priority")}>
                <DarkSelect
                  value={f("priority")}
                  onChange={(v) => setField("priority", v)}
                  options={PRIORITIES}
                  placeholder="Select..."
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField label="ARB Number" aiFilled={aiFilled.has("arbNumber")}>
                <input
                  className={fieldInputClass(aiFilled.has("arbNumber"))}
                  placeholder="e.g. ARB-2024-042"
                  value={f("arbNumber")}
                  onChange={(e) => setField("arbNumber", e.target.value)}
                />
              </FormField>
              <FormField label="ETA" required aiFilled={aiFilled.has("eta")}>
                <input
                  type="date"
                  className={fieldInputClass(aiFilled.has("eta"))}
                  value={f("eta")}
                  onChange={(e) => setField("eta", e.target.value)}
                />
              </FormField>
            </div>

            <FormField label="Use Case Summary" required aiFilled={aiFilled.has("useCaseSummary")}>
              <textarea
                rows={3}
                className={`${fieldInputClass(aiFilled.has("useCaseSummary"))} resize-none`}
                placeholder="Describe the use case this release task addresses"
                value={f("useCaseSummary")}
                onChange={(e) => setField("useCaseSummary", e.target.value)}
              />
            </FormField>
          </div>

          {/* Sticky-feel bottom bar */}
          <div className="flex items-center justify-end gap-3 mt-8 pt-5 border-t border-neutral-800">
            <button className={`px-4 py-2 rounded-lg text-sm text-neutral-300 border border-neutral-700 hover:bg-neutral-900 transition-colors ${font}`}>
              Save Draft
            </button>
            <button
              disabled={!requiredFormFilled}
              className={`px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${font}`}
            >
              Submit RR
            </button>
          </div>
          </>
          ) : activePage === "identifiers" ? (
          <>
          {/* ── Identifiers (User Story + ARB, simplified, AI-fillable) ── */}
          <div className="flex items-center justify-between mb-1">
            <h1 className={`text-neutral-50 text-2xl ${fontSemi}`}>Identifiers</h1>
            <span className="px-3 py-1 rounded-full text-[12px] text-neutral-300 border border-neutral-700 bg-neutral-900">
              {status}
            </span>
          </div>
          <p className="text-neutral-500 text-sm mb-5">User Story and ARB details — give the assistant your IDs and it estimates the rest</p>

          <div className="flex flex-col gap-6">
            <div>
              <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${fontSemi}`}>User Story</p>
              <div className="flex flex-col gap-5">
                <FormField label="User Story ID" required aiFilled={aiFilled.has("userStoryId")}>
                  <input
                    className={fieldInputClass(aiFilled.has("userStoryId"))}
                    placeholder="e.g. US-4821"
                    value={f("userStoryId")}
                    onChange={(e) => setField("userStoryId", e.target.value)}
                  />
                </FormField>
                <FormField label="Description" aiFilled={aiFilled.has("storyDescription")}>
                  <textarea
                    rows={3}
                    className={`${fieldInputClass(aiFilled.has("storyDescription"))} resize-none`}
                    placeholder="Describe the user story..."
                    value={f("storyDescription")}
                    onChange={(e) => setField("storyDescription", e.target.value)}
                  />
                </FormField>
                <FormField label="Proposed Solution" aiFilled={aiFilled.has("proposedSolution")}>
                  <textarea
                    rows={3}
                    className={`${fieldInputClass(aiFilled.has("proposedSolution"))} resize-none`}
                    placeholder="What is the proposed solution?"
                    value={f("proposedSolution")}
                    onChange={(e) => setField("proposedSolution", e.target.value)}
                  />
                </FormField>
                <FormField label="Business Benefit" aiFilled={aiFilled.has("businessBenefit")}>
                  <textarea
                    rows={3}
                    className={`${fieldInputClass(aiFilled.has("businessBenefit"))} resize-none`}
                    placeholder="What business value does this deliver?"
                    value={f("businessBenefit")}
                    onChange={(e) => setField("businessBenefit", e.target.value)}
                  />
                </FormField>
              </div>
            </div>

            <div>
              <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${fontSemi}`}>ARB</p>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="ARB Number" required aiFilled={aiFilled.has("arbNumber")}>
                  <input
                    className={fieldInputClass(aiFilled.has("arbNumber"))}
                    placeholder="e.g. ARB-2026-042"
                    value={f("arbNumber")}
                    onChange={(e) => setField("arbNumber", e.target.value)}
                  />
                </FormField>
                <FormField label="ARB Name" aiFilled={aiFilled.has("arbName")}>
                  <input
                    className={fieldInputClass(aiFilled.has("arbName"))}
                    placeholder="Enter ARB name..."
                    value={f("arbName")}
                    onChange={(e) => setField("arbName", e.target.value)}
                  />
                </FormField>
              </div>
            </div>
          </div>
          </>
          ) : (
          <>
          {/* ── RR Document (simplified, AI-fillable) ── */}
          <div className="flex items-center justify-between mb-1">
            <h1 className={`text-neutral-50 text-2xl ${fontSemi}`}>RR Document</h1>
            <span className="px-3 py-1 rounded-full text-[12px] text-neutral-300 border border-neutral-700 bg-neutral-900">
              {status}
            </span>
          </div>
          <p className="text-neutral-500 text-sm mb-5">Key document sections — ask the assistant to draft them from your conversation</p>

          <div className="flex flex-col gap-6">
            <div>
              <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${fontSemi}`}>Introduction</p>
              <div className="flex flex-col gap-5">
                <FormField label="Background" aiFilled={aiFilled.has("background")}>
                  <textarea
                    rows={3}
                    className={`${fieldInputClass(aiFilled.has("background"))} resize-none`}
                    placeholder="What led to this release?"
                    value={f("background")}
                    onChange={(e) => setField("background", e.target.value)}
                  />
                </FormField>
                <FormField label="Objective" aiFilled={aiFilled.has("objective")}>
                  <textarea
                    rows={3}
                    className={`${fieldInputClass(aiFilled.has("objective"))} resize-none`}
                    placeholder="What should this release achieve?"
                    value={f("objective")}
                    onChange={(e) => setField("objective", e.target.value)}
                  />
                </FormField>
              </div>
            </div>

            <div>
              <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${fontSemi}`}>Data Paths</p>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Source Path" aiFilled={aiFilled.has("sourcePath")}>
                  <input
                    className={fieldInputClass(aiFilled.has("sourcePath"))}
                    placeholder="e.g. /mnt/raw/upi/transactions"
                    value={f("sourcePath")}
                    onChange={(e) => setField("sourcePath", e.target.value)}
                  />
                </FormField>
                <FormField label="Target Path" aiFilled={aiFilled.has("targetPath")}>
                  <input
                    className={fieldInputClass(aiFilled.has("targetPath"))}
                    placeholder="e.g. /mnt/curated/retail/enriched"
                    value={f("targetPath")}
                    onChange={(e) => setField("targetPath", e.target.value)}
                  />
                </FormField>
              </div>
            </div>

            <div>
              <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${fontSemi}`}>Table Information</p>
              <FormField label="Impacted Tables" aiFilled={aiFilled.has("tables")}>
                <textarea
                  rows={3}
                  className={`${fieldInputClass(aiFilled.has("tables"))} resize-none`}
                  placeholder="One table per line, e.g. retail.txn_enriched"
                  value={f("tables")}
                  onChange={(e) => setField("tables", e.target.value)}
                />
              </FormField>
            </div>

            <div>
              <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${fontSemi}`}>Execution Steps</p>
              <FormField label="Steps" aiFilled={aiFilled.has("executionSteps")}>
                <textarea
                  rows={4}
                  className={`${fieldInputClass(aiFilled.has("executionSteps"))} resize-none`}
                  placeholder="Ordered deployment steps, one per line"
                  value={f("executionSteps")}
                  onChange={(e) => setField("executionSteps", e.target.value)}
                />
              </FormField>
            </div>

            <div>
              <p className={`text-[11px] uppercase tracking-wide text-neutral-500 mb-3 ${fontSemi}`}>Test Results</p>
              <FormField label="Summary" aiFilled={aiFilled.has("testSummary")}>
                <textarea
                  rows={3}
                  className={`${fieldInputClass(aiFilled.has("testSummary"))} resize-none`}
                  placeholder="What was tested and the outcome"
                  value={f("testSummary")}
                  onChange={(e) => setField("testSummary", e.target.value)}
                />
              </FormField>
            </div>
          </div>
          </>
          )}
        </div>
      </div>

      {/* ── Assistant panel ── */}
      <AssistantPanel
        setup={setup}
        draftSlotRef={setDraftSlot}
        extra={<DraftFlow key={draftEpoch} rrId={rrId} controlsSlot={draftSlot} chatContext={chatContext} request={draftRequest} onDiscard={afterDiscard} />}
        extraAt={draftAt}
        stage={currentStage}
        rrId={rrId}
        rrLabel={rrLabel}
        rrTitle={rrTitle}
        rrStatus={rrStatus}
        rrType={rrType}
        progressLabel={progressLabel}
        onSwitchRR={onSwitchRR}
        messages={messages}
        onSend={handleSend}
        onFill={handleFill}
        onApply={handleApply}
        onUndo={handleUndo}
        onToggleEdit={handleToggleEdit}
        onEditValue={handleEditValue}
        onReset={handleReset}
      />
    </div>
  );
}
