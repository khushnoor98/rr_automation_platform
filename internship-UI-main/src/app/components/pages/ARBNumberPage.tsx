import { useState, useRef, useEffect } from "react";
import { Upload, TrashCan, Checkmark } from "@carbon/icons-react";
import { useARB, useSaveARB } from "../../../hooks/useARB";

const inputClass =
  "w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-600 transition-colors font-['Lexend:Regular',_sans-serif]";

const labelClass =
  "block text-xs text-neutral-400 mb-1.5 font-['Lexend:Regular',_sans-serif]";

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
        {!optional && <span className="text-blue-500 ml-0.5">*</span>}
        {optional && <span className="ml-1 text-neutral-600">(optional)</span>}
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
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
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
        <span className={value ? "text-neutral-50" : "text-neutral-600"}>{value || placeholder}</span>
        <svg
          width="12" height="12" viewBox="0 0 12 12"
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
              className={`w-full px-3 py-2.5 text-sm text-left transition-colors hover:bg-neutral-800 font-['Lexend:Regular',_sans-serif] ${value === opt ? "text-neutral-50" : "text-neutral-400"}`}
            >
              {opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MultiSelect({
  placeholder,
  options,
  value,
  onChange,
}: {
  placeholder: string;
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  const toggle = (opt: string) => {
    onChange(value.includes(opt) ? value.filter((v) => v !== opt) : [...value, opt]);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm outline-none transition-colors hover:border-neutral-600 font-['Lexend:Regular',_sans-serif]"
      >
        <span className={value.length ? "text-neutral-50" : "text-neutral-600"}>
          {value.length ? value.join(", ") : placeholder}
        </span>
        <svg width="12" height="12" viewBox="0 0 12 12" className={`text-neutral-500 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} fill="none">
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-neutral-900 border border-neutral-700 rounded-xl overflow-hidden shadow-2xl shadow-black/60">
          {options.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => toggle(opt)}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-left transition-colors hover:bg-neutral-800 font-['Lexend:Regular',_sans-serif]"
            >
              <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${value.includes(opt) ? "bg-blue-600 border-blue-600" : "border-neutral-600"}`}>
                {value.includes(opt) && (
                  <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                    <path d="M1.5 4l2 2 3-3" stroke="white" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
              <span className={value.includes(opt) ? "text-neutral-50" : "text-neutral-400"}>{opt}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const QUEUE_ROWS = [
  { key: "queueName",         label: "Queue Name" },
  { key: "availableMemory",   label: "Available Memory" },
  { key: "allocatedMemory",   label: "Allocated Memory" },
  { key: "queueUtilisation",  label: "Queue Utilisation %" },
  { key: "executors",         label: "Executors" },
  { key: "executerMemory",    label: "Executer Memory" },
  { key: "driverMemory",      label: "Driver Memory" },
  { key: "executorsCores",    label: "Executors Cores" },
  { key: "driverCores",       label: "Driver Cores" },
  { key: "overheadExecutor",  label: "Overhead Executor",  readonly: true },
  { key: "overheadDriver",    label: "Overhead Driver",    readonly: true },
  { key: "containersUsed",    label: "Number of Containers Used" },
  { key: "appMasterMemory",   label: "Application Master Memory" },
] as const;

const QUEUE_DEFAULTS: Record<string, string> = {
  overheadExecutor: "10 % of Executor Memory/354 MB whichever is max",
  overheadDriver:   "10 % of Driver Memory/354 MB whichever is max",
};

type QueueKey = (typeof QUEUE_ROWS)[number]["key"];

const HOSTS = ["Souvagya Sethi", "Rahul Sharma", "Priya Nair", "David Lee", "Ananya Roy"];
const DEV_LEADS = ["Arjun Mehta", "Sneha Gupta", "Tom Harris", "Li Wei", "Fatima Al-Hassan"];
const PLATFORMS = ["Hadoop", "Spark", "Kafka", "Flink", "Databricks", "Azure", "AWS"];
const BUSINESSES = ["Retail Banking", "Corporate Banking", "Insurance", "Wealth Management", "Risk & Compliance"];
const DOMAINS = ["Data Engineering", "Analytics", "ML/AI", "Reporting", "Integration"];
const STATUSES = ["Draft", "Pending Review", "Approved", "Rejected", "On Hold"];
const ATTENDEES = [...HOSTS, ...DEV_LEADS];

interface DFDFile { name: string; size: string }

export function ARBNumberPage() {
  const [tab, setTab] = useState<"summary" | "attachments">("summary");
  const [saved, setSaved] = useState(false);

  // Summary fields
  const [arbName, setArbName] = useState("");
  const [oldArbNumber, setOldArbNumber] = useState("");
  const [host, setHost] = useState("");
  const [devLead, setDevLead] = useState("");
  const [description, setDescription] = useState("");
  const [platform, setPlatform] = useState("");
  const [business, setBusiness] = useState("");
  const [domain, setDomain] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [status, setStatus] = useState("");
  const [attendees, setAttendees] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState("");

  // Queue analysis
  const [queueData, setQueueData] = useState<Record<string, string>>(QUEUE_DEFAULTS);

  // DFD upload
  const [dfdFile, setDfdFile] = useState<DFDFile | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: remote } = useARB();
  const saveARB = useSaveARB();

  // Populate state from server on first load
  useEffect(() => {
    if (!remote) return;
    if (remote.arbName      !== undefined) setArbName(remote.arbName);
    if (remote.oldArbNumber !== undefined) setOldArbNumber(remote.oldArbNumber);
    if (remote.host         !== undefined) setHost(remote.host);
    if (remote.devLead      !== undefined) setDevLead(remote.devLead);
    if (remote.description  !== undefined) setDescription(remote.description);
    if (remote.platform     !== undefined) setPlatform(remote.platform);
    if (remote.business     !== undefined) setBusiness(remote.business);
    if (remote.domain       !== undefined) setDomain(remote.domain);
    if (remote.scheduleDate !== undefined) setScheduleDate(remote.scheduleDate);
    if (remote.status       !== undefined) setStatus(remote.status);
    if (remote.attendees    !== undefined) setAttendees(remote.attendees);
    if (remote.suggestions  !== undefined) setSuggestions(remote.suggestions);
    if (remote.queueData    !== undefined) setQueueData({ ...QUEUE_DEFAULTS, ...remote.queueData });
  // ponytail: run once when remote data arrives; dep on remote object identity is sufficient
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote]);

  const setQueueField = (key: string, val: string) =>
    setQueueData((prev) => ({ ...prev, [key]: val }));

  const handleFileDrop = (file: File) => {
    setDfdFile({ name: file.name, size: `${(file.size / 1024).toFixed(1)} KB` });
  };

  const handleSave = () => {
    saveARB.mutate(
      { arbName, oldArbNumber, host, devLead, description, platform, business, domain, scheduleDate, status, attendees, suggestions, queueData },
      {
        onSuccess: () => {
          setSaved(true);
          setTimeout(() => setSaved(false), 2000);
        },
      }
    );
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-neutral-50 text-2xl font-semibold font-['Lexend:SemiBold',_sans-serif]">ARB Number</h1>
            <p className="text-neutral-500 text-sm mt-1 font-['Lexend:Regular',_sans-serif]">
              Architecture Review Board request details
            </p>
          </div>
          <button
            onClick={handleSave}
            disabled={saveARB.isPending || !arbName.trim()}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 transition-colors hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed font-['Lexend:Regular',_sans-serif]"
          >
            {saved && <Checkmark size={14} />}
            {saveARB.isPending ? "Saving…" : saved ? "Saved" : "Save ARB"}
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-8 bg-neutral-900 rounded-xl p-1 w-fit">
          {(["summary", "attachments"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors font-['Lexend:Regular',_sans-serif] capitalize ${
                tab === t
                  ? "bg-neutral-700 text-neutral-50"
                  : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              {t === "summary" ? "Summary" : "Attachments"}
            </button>
          ))}
        </div>

        {tab === "summary" && (
          <div className="flex flex-col gap-5">
            {/* ARB Name */}
            <Field label="ARB Name">
              <TextInput placeholder="Enter ARB name..." value={arbName} onChange={setArbName} />
            </Field>

            {/* Old ARB Number */}
            <Field label="Old ARB Number" optional>
              <TextInput placeholder="e.g. ARB-2023-042" value={oldArbNumber} onChange={setOldArbNumber} />
            </Field>

            {/* Host + Dev Lead */}
            <div className="grid grid-cols-2 gap-4">
              <Field label="ARB Host">
                <CustomSelect placeholder="Select host" options={HOSTS} value={host} onChange={setHost} />
              </Field>
              <Field label="ARB Development Lead">
                <CustomSelect placeholder="Select lead" options={DEV_LEADS} value={devLead} onChange={setDevLead} />
              </Field>
            </div>

            {/* Description */}
            <Field label="Description" optional>
              <TextArea placeholder="Describe the ARB request..." value={description} onChange={setDescription} rows={4} />
            </Field>

            {/* Platform + Business + Domain */}
            <div className="grid grid-cols-3 gap-4">
              <Field label="Platform">
                <CustomSelect placeholder="Select platform" options={PLATFORMS} value={platform} onChange={setPlatform} />
              </Field>
              <Field label="Business">
                <CustomSelect placeholder="Select business" options={BUSINESSES} value={business} onChange={setBusiness} />
              </Field>
              <Field label="Domain">
                <CustomSelect placeholder="Select domain" options={DOMAINS} value={domain} onChange={setDomain} />
              </Field>
            </div>

            {/* Schedule Date + Status */}
            <div className="grid grid-cols-2 gap-4">
              <Field label="ARB Schedule Date" optional>
                <input
                  type="datetime-local"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className={`${inputClass} [color-scheme:dark]`}
                />
              </Field>
              <Field label="ARB Status" optional>
                <CustomSelect placeholder="Select status" options={STATUSES} value={status} onChange={setStatus} />
              </Field>
            </div>

            {/* Attendees */}
            <Field label="ARB Attendees" optional>
              <MultiSelect placeholder="Select attendees" options={ATTENDEES} value={attendees} onChange={setAttendees} />
            </Field>

            {/* Suggestions */}
            <Field label="ARB Suggestions and Reverts" optional>
              <TextArea placeholder="Enter suggestions or revert notes..." value={suggestions} onChange={setSuggestions} rows={4} />
            </Field>
          </div>
        )}

        {tab === "attachments" && (
          <div className="flex flex-col gap-8">
            {/* DFD Upload */}
            <div>
              <h2 className="text-neutral-50 text-sm font-semibold font-['Lexend:SemiBold',_sans-serif] mb-1">
                Data Flow Diagram (DFD)
                <span className="text-blue-500 ml-0.5">*</span>
              </h2>
              <p className="text-xs text-neutral-500 mb-3 font-['Lexend:Regular',_sans-serif]">
                Upload the DFD diagram for this ARB request (PDF, PNG, or JPEG)
              </p>

              {dfdFile ? (
                <div className="flex items-center justify-between bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-blue-600/20 flex items-center justify-center">
                      <Upload size={14} className="text-blue-400" />
                    </div>
                    <div>
                      <p className="text-sm text-neutral-50 font-['Lexend:Regular',_sans-serif]">{dfdFile.name}</p>
                      <p className="text-xs text-neutral-500 font-['Lexend:Regular',_sans-serif]">{dfdFile.size}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setDfdFile(null)}
                    className="text-neutral-600 hover:text-red-400 transition-colors"
                  >
                    <TrashCan size={16} />
                  </button>
                </div>
              ) : (
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files[0];
                    if (file) handleFileDrop(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-10 flex flex-col items-center gap-3 cursor-pointer transition-colors ${
                    dragOver ? "border-blue-500 bg-blue-500/5" : "border-neutral-800 hover:border-neutral-600"
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center">
                    <Upload size={18} className="text-neutral-400" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm text-neutral-300 font-['Lexend:Regular',_sans-serif]">
                      Drop your DFD here, or <span className="text-blue-400">browse</span>
                    </p>
                    <p className="text-xs text-neutral-600 mt-1 font-['Lexend:Regular',_sans-serif]">
                      PDF, PNG, JPEG — max 20 MB
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileDrop(file);
                    }}
                  />
                </div>
              )}
            </div>

            {/* Queue Analysis */}
            <div>
              <h2 className="text-neutral-50 text-sm font-semibold font-['Lexend:SemiBold',_sans-serif] mb-1">
                Queue Analysis
              </h2>
              <p className="text-xs text-neutral-500 mb-3 font-['Lexend:Regular',_sans-serif]">
                Please provide the Queue Analysis for production with artefacts — all jobs will run
                successfully in this Queue on the specific time with Queue Name and Grafana/WXM screenshot.
              </p>

              <div className="border border-neutral-800 rounded-xl overflow-hidden">
                <table className="w-full">
                  <tbody>
                    {QUEUE_ROWS.map((row, i) => {
                      const isReadonly = "readonly" in row && row.readonly;
                      return (
                        <tr
                          key={row.key}
                          className={`border-b border-neutral-800 last:border-b-0 ${i % 2 === 0 ? "bg-neutral-950" : "bg-neutral-900/40"}`}
                        >
                          <td className="px-4 py-3 text-sm text-neutral-400 font-['Lexend:Regular',_sans-serif] w-1/3 whitespace-nowrap">
                            {row.label}
                          </td>
                          <td className="px-4 py-2 w-2/3">
                            {isReadonly ? (
                              <span className="text-sm text-neutral-300 font-['Lexend:Regular',_sans-serif]">
                                {queueData[row.key] ?? ""}
                              </span>
                            ) : (
                              <input
                                type="text"
                                value={queueData[row.key] ?? ""}
                                onChange={(e) => setQueueField(row.key, e.target.value)}
                                className="w-full bg-transparent text-sm text-neutral-50 placeholder:text-neutral-700 outline-none font-['Lexend:Regular',_sans-serif]"
                                placeholder="—"
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        <div className="h-10" />
      </div>
    </div>
  );
}
