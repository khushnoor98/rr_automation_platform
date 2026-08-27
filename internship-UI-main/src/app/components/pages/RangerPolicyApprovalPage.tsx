import { useState, useRef, useEffect } from "react";
import { AddLarge, Search, Close, CheckmarkFilled } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { KANBAN_STATUS_CONFIG, ModalFieldLabel as FieldLabel, ModalListEditor as ListEditor } from "../shared/FormPrimitives";
import { makeId, todayLabel } from "../../../lib/helpers";

type ApprovalStatus = "Approved" | "Reviewing" | "Pending";

interface PolicyRequest {
  id: string;
  policyName: string;
  teamLeads: string[];
  rrNumber: string;
  description: string;
  status: ApprovalStatus;
  date: string;
}

interface ModalForm {
  policyName: string;
  teamLeads: string[];
  rrNumber: string;
  description: string;
}

const EMPTY_FORM: ModalForm = { policyName: "", teamLeads: [], rrNumber: "", description: "" };


const STATUS_CONFIG = KANBAN_STATUS_CONFIG;
const COLUMNS: ApprovalStatus[] = ["Approved", "Reviewing", "Pending"];

function CreatePolicyModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (item: PolicyRequest) => void }) {
  const [form, setForm] = useState<ModalForm>(EMPTY_FORM);
  const [leadInput, setLeadInput] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => { firstRef.current?.focus(); }, []);

  function setField<K extends keyof ModalForm>(k: K, v: ModalForm[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function addLead() {
    const t = leadInput.trim();
    if (!t) return;
    setField("teamLeads", [...form.teamLeads, t]);
    setLeadInput("");
  }

  const isValid =
    form.policyName.trim() !== "" &&
    form.teamLeads.length >= 1 &&
    form.rrNumber.trim() !== "" &&
    form.description.trim() !== "";

  function handleSubmit() {
    if (!isValid) return;
    onSubmit({
      id: makeId("rp"),
      policyName: form.policyName.trim(),
      teamLeads: form.teamLeads,
      rrNumber: form.rrNumber.trim(),
      description: form.description.trim(),
      status: "Pending",
      date: todayLabel(),
    });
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
              <p className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>Ranger policy approval sent for review</p>
              <p className={`text-neutral-500 text-sm mt-1 ${font}`}>"{form.policyName}" has been added as Pending.</p>
            </div>
            <button onClick={onClose} className={`mt-2 px-5 py-2 rounded-lg text-sm font-medium text-white ${fontSemi} bg-blue-600`}>Done</button>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 shrink-0">
              <div>
                <h2 className={`text-neutral-50 text-base font-semibold ${fontSemi}`}>Submit Ranger Policy Approval</h2>
                <p className={`text-neutral-500 text-xs mt-0.5 ${font}`}>Request sign-off for a Ranger policy change</p>
              </div>
              <button onClick={onClose} className="text-neutral-500 hover:text-neutral-300 transition-colors">
                <Close size={18} />
              </button>
            </div>

            <div className="px-6 py-5 flex flex-col gap-5 overflow-y-auto">
              <div>
                <FieldLabel label="Policy name" required />
                <input
                  ref={firstRef}
                  type="text"
                  placeholder="e.g. hive_prod_finance_read"
                  value={form.policyName}
                  onChange={(e) => setField("policyName", e.target.value)}
                  className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
                />
              </div>

              <ListEditor
                label="Team leads"
                required
                placeholder="lead@company.com"
                items={form.teamLeads}
                inputValue={leadInput}
                onInputChange={setLeadInput}
                onAdd={addLead}
                onRemove={(i) => setField("teamLeads", form.teamLeads.filter((_, idx) => idx !== i))}
              />

              <div>
                <FieldLabel label="RR number" required />
                <input
                  type="text"
                  placeholder="e.g. RR-2024-113"
                  value={form.rrNumber}
                  onChange={(e) => setField("rrNumber", e.target.value)}
                  className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors ${font}`}
                />
              </div>

              <div>
                <FieldLabel label="Description" required />
                <textarea
                  placeholder="Describe the Ranger policy change and why it is needed for this release…"
                  value={form.description}
                  onChange={(e) => setField("description", e.target.value)}
                  rows={4}
                  className={`w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-500 transition-colors resize-none ${font}`}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-neutral-800 shrink-0">
              <button onClick={onClose} className={`px-4 py-2 rounded-lg text-sm text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800 transition-colors ${font}`}>
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={!isValid}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white transition-opacity ${fontSemi} ${!isValid ? "opacity-40 cursor-not-allowed" : ""} bg-blue-600`}
              >
                <AddLarge size={14} />
                Send for Review
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function PolicyCard({ item }: { item: PolicyRequest }) {
  const cfg = STATUS_CONFIG[item.status];
  const primaryLead = item.teamLeads[0] ?? "";
  const extra = item.teamLeads.length - 1;

  return (
    <div className={`bg-neutral-900 border rounded-xl p-4 transition-colors ${cfg.card}`}>
      <div className={`text-sm font-semibold text-neutral-100 leading-snug mb-1 font-mono ${fontSemi}`}>{item.policyName}</div>
      <div className={`text-[11px] mb-2 ${font}`}>
        <span className="text-neutral-600">RR · </span>
        <span className="text-neutral-400">{item.rrNumber}</span>
      </div>
      <div className={`text-[11px] text-neutral-500 leading-relaxed mb-3 line-clamp-2 ${font}`}>{item.description}</div>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[10px] text-neutral-500 truncate ${font}`}>{primaryLead}{extra > 0 ? ` +${extra} more` : ""}</span>
        <span className={`text-[10px] text-neutral-600 shrink-0 ${font}`}>{item.date}</span>
      </div>
    </div>
  );
}

export function RangerPolicyApprovalPage() {
  const [requests, setRequests] = useState<PolicyRequest[]>([]);
  const [query, setQuery] = useState("");
  const [showModal, setShowModal] = useState(false);

  const filtered = query.trim()
    ? requests.filter(
        (r) =>
          r.policyName.toLowerCase().includes(query.toLowerCase()) ||
          r.rrNumber.toLowerCase().includes(query.toLowerCase()) ||
          r.description.toLowerCase().includes(query.toLowerCase())
      )
    : requests;

  const byStatus = (s: ApprovalStatus) => filtered.filter((r) => r.status === s);

  return (
    <div className="flex-1 h-full overflow-y-auto p-8 bg-[#000000]">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>Ranger Policy Approval</h1>
          <p className={`text-neutral-400 text-sm mt-1 ${font}`}>Request and track sign-offs for Apache Ranger policy changes</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white ${fontSemi} bg-blue-600`}
        >
          <AddLarge size={16} />
          Submit Policy Approval
        </button>
      </div>

      <div className="relative mb-6">
        <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
        <input
          type="text"
          placeholder="Search by policy name, RR number, or description…"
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
                <span className={`text-xs px-2 py-0.5 rounded-full bg-black/30 ${cfg.headerText} ${font}`}>{items.length}</span>
              </div>
              <div className="flex flex-col gap-3">
                {items.map((item) => <PolicyCard key={item.id} item={item} />)}
                {items.length === 0 && <div className={`text-neutral-600 text-xs text-center py-8 ${font}`}>No approvals</div>}
              </div>
            </div>
          );
        })}
      </div>

      <div className={`mt-6 text-neutral-600 text-xs ${font}`}>
        {filtered.length} of {requests.length} approvals · {requests.filter((r) => r.status === "Approved").length} approved
      </div>

      {showModal && (
        <CreatePolicyModal
          onClose={() => setShowModal(false)}
          onSubmit={(item) => {
            setRequests((prev) => [item, ...prev]);
            setShowModal(false);
          }}
        />
      )}
    </div>
  );
}
