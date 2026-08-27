import { useState, useRef, useEffect } from "react";
import { Add, Link, CheckmarkFilled } from "@carbon/icons-react";

const inputClass =
  "w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-600 transition-colors font-['Lexend:Regular',_sans-serif]";

const labelClass =
  "block text-xs text-neutral-400 mb-1.5 font-['Lexend:Regular',_sans-serif]";

const dividerClass = "border-t border-neutral-800 my-6";

function Field({
  label,
  optional,
  children,
}: {
  label: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className={labelClass}>
        {label}
        {optional && (
          <span className="ml-1 text-neutral-600">(optional)</span>
        )}
      </label>
      {children}
    </div>
  );
}

function TextInput({
  placeholder,
  value,
  onChange,
}: {
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="text"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={inputClass}
    />
  );
}

function TextArea({
  placeholder,
  value,
  onChange,
  rows = 3,
}: {
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
}) {
  return (
    <textarea
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={rows}
      className={`${inputClass} resize-none`}
    />
  );
}

function CustomSelect({
  placeholder,
  options,
  value,
  onChange,
}: {
  placeholder: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm outline-none transition-colors hover:border-neutral-600 focus:border-neutral-600 font-['Lexend:Regular',_sans-serif]"
      >
        <span className={value ? "text-neutral-50" : "text-neutral-600"}>
          {value || placeholder}
        </span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          className={`text-neutral-500 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
        >
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-xl overflow-hidden shadow-2xl shadow-black/60">
          {options.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => { onChange(opt); setOpen(false); }}
              className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-left transition-colors hover:bg-neutral-800 font-['Lexend:Regular',_sans-serif]"
            >
              <span className={value === opt ? "text-neutral-50" : "text-neutral-400"}>
                {opt}
              </span>
              {value === opt && (
                <CheckmarkFilled size={14} className="text-blue-500 shrink-0" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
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

interface LinkItem { id: number; url: string }

export function UserStoryPage() {
  const [description, setDescription] = useState("");
  const [currentProcess, setCurrentProcess] = useState("");
  const [proposedSolution, setProposedSolution] = useState("");
  const [businessBenefit, setBusinessBenefit] = useState("");
  const [onHoldReason, setOnHoldReason] = useState("");
  const [blockedReason, setBlockedReason] = useState("");
  const [suspendedReason, setSuspendedReason] = useState("");

  const [vertical, setVertical] = useState("");
  const [platform, setPlatform] = useState("");
  const [priority, setPriority] = useState("");

  const [pdm, setPdm] = useState("");
  const [techLead, setTechLead] = useState("");
  const [opsLead, setOpsLead] = useState("");
  const [uatSpoc, setUatSpoc] = useState("");
  const [jiraLead, setJiraLead] = useState("");
  const [brLead, setBrLead] = useState("");
  const [pdmField, setPdmField] = useState("");

  const [bizTeamLead, setBizTeamLead] = useState("");
  const [bizSponsor, setBizSponsor] = useState("");
  const [bizStakeholder, setBizStakeholder] = useState("");
  const [bizTeam, setBizTeam] = useState("");

  const [devEta, setDevEta] = useState("");
  const [devEtaReason, setDevEtaReason] = useState("");
  const [deployEta, setDeployEta] = useState("");
  const [deployEtaReason, setDeployEtaReason] = useState("");
  const [uatEta, setUatEta] = useState("");
  const [uatEtaReason, setUatEtaReason] = useState("");
  const [goLiveEta, setGoLiveEta] = useState("");
  const [goLiveEtaReason, setGoLiveEtaReason] = useState("");
  const [estimatedTime, setEstimatedTime] = useState("");
  const [actualTime, setActualTime] = useState("");

  const [originalEstimate, setOriginalEstimate] = useState("");
  const [completed, setCompleted] = useState("");

  const [links, setLinks] = useState<LinkItem[]>([]);
  const [linkInput, setLinkInput] = useState("");
  const [relatedWork, setRelatedWork] = useState("");

  const addLink = () => {
    const trimmed = linkInput.trim();
    if (!trimmed) return;
    setLinks((prev) => [...prev, { id: Date.now(), url: trimmed }]);
    setLinkInput("");
  };

  const removeLink = (id: number) =>
    setLinks((prev) => prev.filter((l) => l.id !== id));

  const progress =
    originalEstimate && completed && Number(originalEstimate) > 0
      ? Math.min(100, Math.round((Number(completed) / Number(originalEstimate)) * 100))
      : null;

  const businessVerticals = ["Retail Banking", "Corporate Banking", "Insurance", "Wealth Management", "Risk & Compliance"];
  const platforms = ["Web", "Mobile", "API", "Data Platform", "Internal Tools"];
  const priorities = ["Critical", "High", "Medium", "Low"];

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-neutral-50 text-2xl font-semibold font-['Lexend:SemiBold',_sans-serif]">
              User Story ID
            </h1>
            <p className="text-neutral-500 text-sm mt-1 font-['Lexend:Regular',_sans-serif]">
              Enter all required details for this user story
            </p>
          </div>
          <button
            className="px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors font-['Lexend:Regular',_sans-serif] bg-blue-600"
          >
            Save Story
          </button>
        </div>

        {/* Essential Information */}
        <SectionHeader title="Essential Information" />
        <div className="flex flex-col gap-4 mb-2">
          <Field label="Description">
            <TextArea placeholder="Describe the user story..." value={description} onChange={setDescription} rows={3} />
          </Field>
          <Field label="Current Process">
            <TextArea placeholder="What is the current process?" value={currentProcess} onChange={setCurrentProcess} />
          </Field>
          <Field label="Proposed Solution">
            <TextArea placeholder="What is the proposed solution?" value={proposedSolution} onChange={setProposedSolution} />
          </Field>
          <Field label="Business Benefit">
            <TextArea placeholder="What business value does this deliver?" value={businessBenefit} onChange={setBusinessBenefit} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="On Hold Reason" optional>
              <TextInput value={onHoldReason} onChange={setOnHoldReason} placeholder="Reason..." />
            </Field>
            <Field label="Blocked Reason" optional>
              <TextInput value={blockedReason} onChange={setBlockedReason} placeholder="Reason..." />
            </Field>
            <Field label="Suspended Reason" optional>
              <TextInput value={suspendedReason} onChange={setSuspendedReason} placeholder="Reason..." />
            </Field>
          </div>
        </div>

        <div className={dividerClass} />

        {/* Work Items */}
        <SectionHeader title="Work Items" />
        <div className="grid grid-cols-3 gap-4 mb-2">
          <Field label="Business Vertical">
            <CustomSelect placeholder="Select vertical" options={businessVerticals} value={vertical} onChange={setVertical} />
          </Field>
          <Field label="Platform">
            <CustomSelect placeholder="Select platform" options={platforms} value={platform} onChange={setPlatform} />
          </Field>
          <Field label="Priority">
            <CustomSelect placeholder="Select priority" options={priorities} value={priority} onChange={setPriority} />
          </Field>
        </div>

        <div className={dividerClass} />

        {/* Team Details */}
        <SectionHeader title="Team Details" />
        <div className="grid grid-cols-2 gap-4 mb-2">
          <Field label="Product Data Manager">
            <TextInput value={pdm} onChange={setPdm} placeholder="Name..." />
          </Field>
          <Field label="Tech Lead">
            <TextInput value={techLead} onChange={setTechLead} placeholder="Name..." />
          </Field>
          <Field label="Operations Lead">
            <TextInput value={opsLead} onChange={setOpsLead} placeholder="Name..." />
          </Field>
          <Field label="UAT SPOC">
            <TextInput value={uatSpoc} onChange={setUatSpoc} placeholder="Name..." />
          </Field>
          <Field label="Jira Lead">
            <TextInput value={jiraLead} onChange={setJiraLead} placeholder="Name..." />
          </Field>
          <Field label="BR Lead">
            <TextInput value={brLead} onChange={setBrLead} placeholder="Name..." />
          </Field>
          <Field label="PDM">
            <TextInput value={pdmField} onChange={setPdmField} placeholder="Name..." />
          </Field>
        </div>

        <div className={dividerClass} />

        {/* Business Details */}
        <SectionHeader title="Business Details" />
        <div className="grid grid-cols-2 gap-4 mb-2">
          <Field label="Business Team Lead">
            <TextInput value={bizTeamLead} onChange={setBizTeamLead} placeholder="Name..." />
          </Field>
          <Field label="Business Sponsor">
            <TextInput value={bizSponsor} onChange={setBizSponsor} placeholder="Name..." />
          </Field>
          <Field label="Business Stakeholder">
            <TextInput value={bizStakeholder} onChange={setBizStakeholder} placeholder="Name..." />
          </Field>
          <Field label="Business Team">
            <TextInput value={bizTeam} onChange={setBizTeam} placeholder="Team name..." />
          </Field>
        </div>

        <div className={dividerClass} />

        {/* Delivery Details */}
        <SectionHeader title="Delivery Details" />
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 mb-2">
          <Field label="Development ETA">
            <DateField label="Development ETA" value={devEta} onChange={setDevEta} />
          </Field>
          <Field label="Dev ETA Change Reason" optional>
            <TextInput value={devEtaReason} onChange={setDevEtaReason} placeholder="Reason for change..." />
          </Field>
          <Field label="Deployment ETA">
            <DateField label="Deployment ETA" value={deployEta} onChange={setDeployEta} />
          </Field>
          <Field label="Deployment ETA Change Reason" optional>
            <TextInput value={deployEtaReason} onChange={setDeployEtaReason} placeholder="Reason for change..." />
          </Field>
          <Field label="UAT ETA">
            <DateField label="UAT ETA" value={uatEta} onChange={setUatEta} />
          </Field>
          <Field label="UAT ETA Change Reason" optional>
            <TextInput value={uatEtaReason} onChange={setUatEtaReason} placeholder="Reason for change..." />
          </Field>
          <Field label="Go Live ETA">
            <DateField label="Go Live ETA" value={goLiveEta} onChange={setGoLiveEta} />
          </Field>
          <Field label="Go Live ETA Change Reason" optional>
            <TextInput value={goLiveEtaReason} onChange={setGoLiveEtaReason} placeholder="Reason for change..." />
          </Field>
          <Field label="Estimated Time">
            <TextInput value={estimatedTime} onChange={setEstimatedTime} placeholder="e.g. 40h" />
          </Field>
          <Field label="Actual Time Spent">
            <TextInput value={actualTime} onChange={setActualTime} placeholder="e.g. 36h" />
          </Field>
        </div>

        <div className={dividerClass} />

        {/* Effort (Hours) */}
        <SectionHeader title="Effort (Hours)" />
        <div className="grid grid-cols-2 gap-4 mb-4">
          <Field label="Original Estimate">
            <TextInput value={originalEstimate} onChange={setOriginalEstimate} placeholder="0" />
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
              <span>{Math.max(0, Number(originalEstimate) - Number(completed))}h remaining</span>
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
