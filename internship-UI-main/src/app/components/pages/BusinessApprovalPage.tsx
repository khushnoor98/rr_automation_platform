import { useState, useRef, useEffect } from "react";
import { AddLarge, Search, Close, CheckmarkFilled } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { KANBAN_STATUS_CONFIG, ModalFieldLabel as FieldLabel, ModalListEditor as ListEditor } from "../shared/FormPrimitives";
import { todayLabel } from "../../../lib/helpers";
import { useApprovalRequests, useCreateApprovalRequest } from "../../../hooks/useApprovalRequests";
import { useRR } from "../../../hooks/useRRs";

// ── Types ─────────────────────────────────────────────────────────────────────

type ApprovalStatus = "Approved" | "Reviewing" | "Pending";

interface ApprovalRequest {
  id: string;
  title: string;
  description: string;
  businessTeam: string;
  approverEmails: string[];
  tables: string[];
  retentionRequired: boolean;
  retentionDuration: string;
  retentionReason: string;
  status: ApprovalStatus;
  date: string;
}

interface ModalForm {
  title: string;
  description: string;
  businessTeam: string;
  approverEmails: string[];
  tables: string[];
  retentionRequired: boolean;
  retentionDuration: string;
  retentionReason: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const EMPTY_FORM: ModalForm = {
  title: "",
  description: "",
  businessTeam: "",
  approverEmails: [],
  tables: [],
  retentionRequired: false,
  retentionDuration: "",
  retentionReason: "",
};


const STATUS_CONFIG = KANBAN_STATUS_CONFIG;
const COLUMNS: ApprovalStatus[] = ["Approved", "Reviewing", "Pending"];

function RetentionSection({
  required,
  duration,
  reason,
  onToggle,
  onDurationChange,
  onReasonChange,
}: {
  required: boolean;
  duration: string;
  reason: string;
  onToggle: (v: boolean) => void;
  onDurationChange: (v: string) => void;
  onReasonChange: (v: string) => void;
}) {
  return (
    <div>
      <FieldLabel label="Retention required?" />
      <div className="flex gap-2 mb-3">
        {(["Yes", "No"] as const).map((opt) => (
          <button
            key={opt}
            type="button"
            onClick={() => onToggle(opt === "Yes")}
            className={`flex-1 py-2 rounded-lg text-sm transition-colors ${font} ${
              (required ? "Yes" : "No") === opt
                ? "bg-blue-600 text-white"
                : "bg-neutral-800 text-neutral-400 border border-neutral-700 hover:border-neutral-600"
            }`}
          >
            {opt}
          </button>
        ))}
      </div>
      {required && (
        <div className="flex flex-col gap-3 pl-3 border-l border-[#2563eb]/40">
          <div>
            <FieldLabel label="Duration required for" required />
            <input
              type="text"
              placeholder="e.g. 2 years, 18 months"
              value={duration}
              onChange={(e) => onDurationChange(e.target.value)}
              className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
            />
          </div>
          <div>
            <FieldLabel label="Why is retention required?" required />
            <textarea
              placeholder="Explain why this data needs to be retained for the specified duration…"
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              rows={3}
              className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors resize-none ${font}`}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ── Create Approval Modal ─────────────────────────────────────────────────────

function CreateApprovalModal({
  rrId,
  rrLabel,
  onClose,
  onSubmit,
}: {
  rrId: string;
  /** The RR number people know it by; rrId is the internal id. */
  rrLabel: string;
  onClose: () => void;
  onSubmit: (item: ApprovalRequest) => Promise<void>;
}) {
  const [form, setForm] = useState<ModalForm>(EMPTY_FORM);
  const [approverInput, setApproverInput] = useState("");
  const [tableInput, setTableInput] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submittedTitle, setSubmittedTitle] = useState("");
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { firstInputRef.current?.focus(); }, []);

  function setField<K extends keyof ModalForm>(key: K, value: ModalForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function addApprover() {
    const trimmed = approverInput.trim();
    if (!trimmed) return;
    setField("approverEmails", [...form.approverEmails, trimmed]);
    setApproverInput("");
  }

  function addTable() {
    const trimmed = tableInput.trim();
    if (!trimmed) return;
    setField("tables", [...form.tables, trimmed]);
    setTableInput("");
  }

  const isValid =
    form.title.trim() !== "" &&
    form.businessTeam.trim() !== "" &&
    form.approverEmails.length >= 1 &&
    (!form.retentionRequired || (form.retentionDuration.trim() !== "" && form.retentionReason.trim() !== ""));

  async function handleSubmit() {
    if (!isValid) return;
    const item: ApprovalRequest = {
      id: "",
      title: form.title.trim(),
      description: form.description.trim() || "No description provided.",
      businessTeam: form.businessTeam.trim(),
      approverEmails: form.approverEmails,
      tables: form.tables,
      retentionRequired: form.retentionRequired,
      retentionDuration: form.retentionDuration.trim(),
      retentionReason: form.retentionReason.trim(),
      status: "Pending",
      date: todayLabel(),
    };
    setSubmittedTitle(item.title);
    await onSubmit(item);
    setSubmitted(true);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.7)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-lg mx-4 flex flex-col max-h-[90vh]">
        {submitted ? (
          <div className="flex flex-col items-center py-10 px-8 gap-4">
            <div className="w-14 h-14 rounded-full bg-green-400/10 flex items-center justify-center">
              <CheckmarkFilled size={28} className="text-green-400" />
            </div>
            <div className="text-center">
              <p className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>Approval request sent</p>
              <p className={`text-neutral-500 text-sm mt-1 ${font}`}>
                "{submittedTitle}" has been added to {rrLabel} as Pending.
              </p>
            </div>
            <button
              onClick={onClose}
              className={`mt-2 px-5 py-2 rounded-lg text-sm font-medium text-white ${fontSemi} bg-blue-600`}
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 shrink-0">
              <div>
                <h2 className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>Create New Approval</h2>
                <p className={`text-neutral-500 text-xs mt-0.5 ${font}`}>For {rrLabel}</p>
              </div>
              <button onClick={onClose} className="text-neutral-500 hover:text-neutral-300 transition-colors">
                <Close size={18} />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="px-6 py-5 flex flex-col gap-5 overflow-y-auto">
              <div>
                <FieldLabel label="Title" required />
                <input
                  ref={firstInputRef}
                  type="text"
                  placeholder="e.g. Finance team sign-off"
                  value={form.title}
                  onChange={(e) => setField("title", e.target.value)}
                  className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
                />
              </div>

              <div>
                <FieldLabel label="Description" />
                <textarea
                  placeholder="What does the approver need to review or confirm?"
                  value={form.description}
                  onChange={(e) => setField("description", e.target.value)}
                  rows={3}
                  className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors resize-none ${font}`}
                />
              </div>

              <div>
                <FieldLabel label="Business team" required />
                <input
                  type="text"
                  placeholder="e.g. Finance, Revenue Ops, Product"
                  value={form.businessTeam}
                  onChange={(e) => setField("businessTeam", e.target.value)}
                  className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
                />
              </div>

              <ListEditor
                label="Approver emails"
                required
                placeholder="approver@company.com"
                items={form.approverEmails}
                inputValue={approverInput}
                onInputChange={setApproverInput}
                onAdd={addApprover}
                onRemove={(i) => setField("approverEmails", form.approverEmails.filter((_, idx) => idx !== i))}
              />

              <ListEditor
                label="Tables required"
                placeholder="hive.prod.schema.table_name"
                items={form.tables}
                inputValue={tableInput}
                onInputChange={setTableInput}
                onAdd={addTable}
                onRemove={(i) => setField("tables", form.tables.filter((_, idx) => idx !== i))}
              />

              <RetentionSection
                required={form.retentionRequired}
                duration={form.retentionDuration}
                reason={form.retentionReason}
                onToggle={(v) => setField("retentionRequired", v)}
                onDurationChange={(v) => setField("retentionDuration", v)}
                onReasonChange={(v) => setField("retentionReason", v)}
              />
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-neutral-800 shrink-0">
              <button
                onClick={onClose}
                className={`px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 transition-colors ${font}`}
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={!isValid}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white transition-opacity ${fontSemi} ${!isValid ? "opacity-40 cursor-not-allowed" : ""} bg-blue-600`}
              >
                <AddLarge size={14} />
                Send Request
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Card ──────────────────────────────────────────────────────────────────────

function ApprovalCard({ item }: { item: ApprovalRequest }) {
  const cfg = STATUS_CONFIG[item.status];
  const primaryApprover = item.approverEmails[0] ?? "";
  const extraApprovers = item.approverEmails.length - 1;

  return (
    <div className={`bg-neutral-900 border rounded-xl p-4 transition-colors ${cfg.card}`}>
      <div className={`text-sm font-semibold text-neutral-100 leading-snug mb-1 ${fontSemi}`}>{item.title}</div>
      <div className={`text-[11px] text-neutral-500 leading-relaxed mb-2 ${font}`}>{item.description}</div>

      <div className={`text-[11px] mb-3 ${font}`}>
        <span className="text-neutral-600">Team · </span>
        <span className="text-neutral-400">{item.businessTeam}</span>
      </div>

      {(item.tables.length > 0 || item.retentionRequired) && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {item.tables.length > 0 && (
            <span className={`text-[10px] px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-400 border border-neutral-700 ${font}`}>
              {item.tables.length} table{item.tables.length !== 1 ? "s" : ""}
            </span>
          )}
          {item.retentionRequired && (
            <span className={`text-[10px] px-2 py-0.5 rounded-full bg-amber-400/10 text-amber-400 border border-amber-400/20 ${font}`}>
              Retention · {item.retentionDuration}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className={`text-[10px] text-neutral-500 truncate ${font}`}>
          {primaryApprover}{extraApprovers > 0 ? ` +${extraApprovers} more` : ""}
        </span>
        <span className={`text-[10px] text-neutral-600 shrink-0 ${font}`}>{item.date}</span>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function BusinessApprovalPage({ rrId }: { rrId: string }) {
  const { data = [] } = useApprovalRequests("business", rrId || undefined);
  const { data: rrRecord } = useRR(rrId);
  const rrLabel = rrRecord?.display_id ?? rrRecord?.title ?? "this RR";
  const approvals = data as unknown as ApprovalRequest[];
  const createMutation = useCreateApprovalRequest();
  const [query, setQuery] = useState("");
  const [showModal, setShowModal] = useState(false);

  const filtered = query.trim()
    ? approvals.filter(
        (a) =>
          a.title.toLowerCase().includes(query.toLowerCase()) ||
          a.businessTeam.toLowerCase().includes(query.toLowerCase()) ||
          a.approverEmails.some((e) => e.toLowerCase().includes(query.toLowerCase())) ||
          a.description.toLowerCase().includes(query.toLowerCase())
      )
    : approvals;

  const byStatus = (status: ApprovalStatus) => filtered.filter((a) => a.status === status);

  return (
    <div className="flex-1 h-full overflow-y-auto p-8 bg-[#000000]">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>Business and Retention Approval</h1>
          <p className={`text-neutral-400 text-sm mt-1 ${font}`}>{rrLabel} · Review and manage business and retention approvals</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white ${fontSemi} bg-blue-600`}
        >
          <AddLarge size={16} />
          Create New Approval
        </button>
      </div>

      <div className="relative mb-6">
        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
        <input
          type="text"
          placeholder="Search by title, team, approver, or description…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`w-full bg-neutral-900 border border-neutral-800 rounded-lg pl-9 pr-4 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-500 outline-none focus:border-neutral-600 transition-colors ${font}`}
        />
      </div>

      <div className="grid grid-cols-3 gap-4">
        {COLUMNS.map((status) => {
          const items = byStatus(status);
          const cfg = STATUS_CONFIG[status];
          return (
            <div key={status}>
              <div className={`flex items-center justify-between px-3 py-2 rounded-lg border mb-3 ${cfg.header}`}>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                  <span className={`text-xs font-semibold ${cfg.headerText} ${fontSemi}`}>{status}</span>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full bg-black/30 ${cfg.headerText} ${font}`}>
                  {items.length}
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {items.map((item) => (
                  <ApprovalCard key={item.id} item={item} />
                ))}
                {items.length === 0 && (
                  <div className={`text-neutral-600 text-xs text-center py-8 ${font}`}>No approvals</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className={`mt-6 text-neutral-600 text-xs ${font}`}>
        {filtered.length} of {approvals.length} approvals · {approvals.filter((a) => a.status === "Approved").length} approved
      </div>

      {showModal && (
        <CreateApprovalModal
          rrId={rrId}
          rrLabel={rrLabel}
          onClose={() => setShowModal(false)}
          onSubmit={async (item) => {
            await createMutation.mutateAsync({ type: "business", rr_id: rrId || undefined, ...item });
          }}
        />
      )}
    </div>
  );
}
