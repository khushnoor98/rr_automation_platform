import { useState } from "react";
import { Add, Link } from "@carbon/icons-react";
import { inputClass, labelClass, dividerClass } from "../../styles/tokens";
import { DarkSelect } from "../shared/DarkSelect";

function Field({ label, optional, children }: { label: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className={labelClass}>
        {label}{optional && <span className="ml-1 text-neutral-600">(optional)</span>}
      </label>
      {children}
    </div>
  );
}

function TextInput({ placeholder, value, onChange }: { placeholder?: string; value: string; onChange: (v: string) => void }) {
  return <input type="text" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} />;
}

function TextArea({ placeholder, value, onChange, rows = 3 }: { placeholder?: string; value: string; onChange: (v: string) => void; rows?: number }) {
  return <textarea placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} rows={rows} className={`${inputClass} resize-none`} />;
}

function CustomSelect({ placeholder, options, value, onChange }: { placeholder: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return <DarkSelect placeholder={placeholder} options={options.map((o) => ({ value: o, label: o }))} value={value} onChange={onChange} />;
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="date"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={`${inputClass} [color-scheme:dark]`}
    />
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-neutral-50 text-sm font-semibold font-['Lexend:SemiBold',_sans-serif] mb-3">
        {title}
      </h2>
      <div className="h-px bg-neutral-800 w-full" />
    </div>
  );
}

interface LinkItem {
  id: number;
  url: string;
}

const BUSINESS_VERTICALS = [
  "Retail Banking",
  "Corporate Banking",
  "Insurance",
  "Wealth Management",
  "Risk & Compliance",
];
const PLATFORMS = ["Web", "Mobile", "API", "Data Platform", "Internal Tools"];
const PRIORITIES = ["Critical", "High", "Medium", "Low"];

export function FeatureIDPage() {
  // Essential Information
  const [description, setDescription] = useState("");
  const [currentProcess, setCurrentProcess] = useState("");
  const [proposedSolution, setProposedSolution] = useState("");
  const [businessBenefit, setBusinessBenefit] = useState("");
  const [onHoldReason, setOnHoldReason] = useState("");
  const [blockedReason, setBlockedReason] = useState("");
  const [suspendedReason, setSuspendedReason] = useState("");

  // Work Items
  const [vertical, setVertical] = useState("");
  const [platform, setPlatform] = useState("");
  const [priority, setPriority] = useState("");

  // Team Details
  const [pdm, setPdm] = useState("");
  const [bizTeamLead, setBizTeamLead] = useState("");
  const [bizSponsor, setBizSponsor] = useState("");
  const [bizStakeholder, setBizStakeholder] = useState("");

  // Delivery Detail
  const [eta, setEta] = useState("");
  const [etaReason, setEtaReason] = useState("");
  const [estimatedTime, setEstimatedTime] = useState("");
  const [actualTime, setActualTime] = useState("");

  // Effort (Hours)
  const [originalEstimate, setOriginalEstimate] = useState("");
  const [completed, setCompleted] = useState("");

  // Development links
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [linkInput, setLinkInput] = useState("");

  // Related Work
  const [relatedWork, setRelatedWork] = useState("");

  const remaining =
    originalEstimate && completed
      ? Math.max(0, Number(originalEstimate) - Number(completed))
      : null;

  const progress =
    originalEstimate && completed && Number(originalEstimate) > 0
      ? Math.min(100, Math.round((Number(completed) / Number(originalEstimate)) * 100))
      : null;

  const addLink = () => {
    const trimmed = linkInput.trim();
    if (!trimmed) return;
    setLinks((prev) => [...prev, { id: Date.now(), url: trimmed }]);
    setLinkInput("");
  };

  const removeLink = (id: number) =>
    setLinks((prev) => prev.filter((l) => l.id !== id));

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-neutral-50 text-2xl font-semibold font-['Lexend:SemiBold',_sans-serif]">
              Feature ID
            </h1>
            <p className="text-neutral-500 text-sm mt-1 font-['Lexend:Regular',_sans-serif]">
              Enter all required details for this feature
            </p>
          </div>
          <button
            className="px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors font-['Lexend:Regular',_sans-serif] bg-blue-600"
          >
            Save Feature
          </button>
        </div>

        {/* Essential Information */}
        <SectionHeader title="Essential Information" />
        <div className="flex flex-col gap-4 mb-2">
          <Field label="Description">
            <TextArea
              placeholder="Describe the feature..."
              value={description}
              onChange={setDescription}
              rows={3}
            />
          </Field>
          <Field label="Current Process">
            <TextArea
              placeholder="What is the current process?"
              value={currentProcess}
              onChange={setCurrentProcess}
            />
          </Field>
          <Field label="Proposed Solution">
            <TextArea
              placeholder="What is the proposed solution?"
              value={proposedSolution}
              onChange={setProposedSolution}
            />
          </Field>
          <Field label="Business Benefit">
            <TextArea
              placeholder="What business value does this deliver?"
              value={businessBenefit}
              onChange={setBusinessBenefit}
            />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="On Hold Reason" optional>
              <TextInput
                value={onHoldReason}
                onChange={setOnHoldReason}
                placeholder="Reason..."
              />
            </Field>
            <Field label="Blocked Reason" optional>
              <TextInput
                value={blockedReason}
                onChange={setBlockedReason}
                placeholder="Reason..."
              />
            </Field>
            <Field label="Suspended Reason" optional>
              <TextInput
                value={suspendedReason}
                onChange={setSuspendedReason}
                placeholder="Reason..."
              />
            </Field>
          </div>
        </div>

        <div className={dividerClass} />

        {/* Work Items */}
        <SectionHeader title="Work Items" />
        <div className="grid grid-cols-3 gap-4 mb-2">
          <Field label="Business Vertical">
            <CustomSelect
              placeholder="Select vertical"
              options={BUSINESS_VERTICALS}
              value={vertical}
              onChange={setVertical}
            />
          </Field>
          <Field label="Platform">
            <CustomSelect
              placeholder="Select platform"
              options={PLATFORMS}
              value={platform}
              onChange={setPlatform}
            />
          </Field>
          <Field label="Priority">
            <CustomSelect
              placeholder="Select priority"
              options={PRIORITIES}
              value={priority}
              onChange={setPriority}
            />
          </Field>
        </div>

        <div className={dividerClass} />

        {/* Team Details */}
        <SectionHeader title="Team Details" />
        <div className="grid grid-cols-2 gap-4 mb-2">
          <Field label="PDM">
            <TextInput value={pdm} onChange={setPdm} placeholder="Name..." />
          </Field>
          <Field label="Business Team Lead">
            <TextInput value={bizTeamLead} onChange={setBizTeamLead} placeholder="Name..." />
          </Field>
          <Field label="Business Sponsor">
            <TextInput value={bizSponsor} onChange={setBizSponsor} placeholder="Name..." />
          </Field>
          <Field label="Business Stakeholder">
            <TextInput value={bizStakeholder} onChange={setBizStakeholder} placeholder="Name..." />
          </Field>
        </div>

        <div className={dividerClass} />

        {/* Delivery Detail */}
        <SectionHeader title="Delivery Detail" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 mb-2">
          <Field label="ETA">
            <DateField label="ETA" value={eta} onChange={setEta} />
          </Field>
          <Field label="ETA Change Reason" optional>
            <TextInput
              value={etaReason}
              onChange={setEtaReason}
              placeholder="Reason for change..."
            />
          </Field>
          <Field label="Estimated Time">
            <TextInput
              value={estimatedTime}
              onChange={setEstimatedTime}
              placeholder="e.g. 40h"
            />
          </Field>
          <Field label="Actual Time Spent">
            <TextInput
              value={actualTime}
              onChange={setActualTime}
              placeholder="e.g. 36h"
            />
          </Field>
        </div>

        <div className={dividerClass} />

        {/* Effort (Hours) */}
        <SectionHeader title="Effort (Hours)" />
        <div className="grid grid-cols-3 gap-4 mb-4">
          <Field label="Original Estimate">
            <TextInput
              value={originalEstimate}
              onChange={setOriginalEstimate}
              placeholder="0"
            />
          </Field>
          <Field label="Remaining">
            <div className={`${inputClass} text-neutral-400`}>
              {remaining !== null ? `${remaining}` : "—"}
            </div>
          </Field>
          <Field label="Completed">
            <TextInput value={completed} onChange={setCompleted} placeholder="0" />
          </Field>
        </div>

        {/* Auto-calculated progress */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3">
          <div className="flex justify-between text-xs mb-2 font-['Lexend:Regular',_sans-serif]">
            <span className="text-neutral-400">Progress</span>
            <span className="text-neutral-50">
              {progress !== null ? `${progress}%` : "—"}
            </span>
          </div>
          <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                backgroundColor: "#2563eb",
                width: progress !== null ? `${progress}%` : "0%",
              }}
            />
          </div>
          {progress !== null && (
            <div className="flex justify-between text-xs mt-2 text-neutral-600 font-['Lexend:Regular',_sans-serif]">
              <span>{completed}h completed</span>
              <span>{remaining}h remaining</span>
            </div>
          )}
        </div>

        <div className={dividerClass} />

        {/* Development */}
        <SectionHeader title="Development" />
        <div className="flex gap-3 mb-3">
          <div className="flex-1 relative">
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500">
              <Link size={14} />
            </div>
            <input
              type="text"
              placeholder="Paste a link..."
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addLink()}
              className={`${inputClass} pl-8`}
            />
          </div>
          <button
            onClick={addLink}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-white transition-colors font-['Lexend:Regular',_sans-serif] bg-blue-600"
          >
            <Add size={14} />
            Add Link
          </button>
        </div>
        {links.length > 0 && (
          <div className="flex flex-col gap-1.5 mb-2">
            {links.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 group"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Link size={12} className="text-neutral-500 shrink-0" />
                  <span className="text-sm text-blue-400 truncate font-['Lexend:Regular',_sans-serif]">
                    {l.url}
                  </span>
                </div>
                <button
                  onClick={() => removeLink(l.id)}
                  className="text-neutral-700 hover:text-red-400 transition-colors text-xs ml-3 opacity-0 group-hover:opacity-100 font-['Lexend:Regular',_sans-serif]"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        <div className={dividerClass} />

        {/* Related Work */}
        <SectionHeader title="Related Work" />
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4">
          <p className="text-xs text-neutral-500 mb-3 font-['Lexend:Regular',_sans-serif]">
            Add an existing work item as a parent
          </p>
          <div className="flex gap-3">
            <TextInput
              value={relatedWork}
              onChange={setRelatedWork}
              placeholder="Work item ID or title..."
            />
            <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-neutral-300 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 transition-colors whitespace-nowrap font-['Lexend:Regular',_sans-serif]">
              <Add size={14} />
              Link Item
            </button>
          </div>
        </div>

        <div className="h-10" />
      </div>
    </div>
  );
}
