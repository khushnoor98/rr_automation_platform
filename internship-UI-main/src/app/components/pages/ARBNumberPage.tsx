import { useState, useRef, useEffect } from "react";
import { Upload, TrashCan, Checkmark } from "@carbon/icons-react";
import { useUseCases, useARBs, useCreateARB, useUpdateARB, useReservedNumbers, useReserveNumber, useVoidNumber, type ARB } from "../../../hooks/useRegistry";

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

  // ARBs live in the registry (process step 1b): each belongs to a use case and gets a
  // database-minted number. This page creates one, or reopens an existing one to edit.
  const { data: useCases = [] } = useUseCases();
  const { data: arbs = [] } = useARBs();
  const createARB = useCreateARB();
  const updateARB = useUpdateARB();
  const [current, setCurrent] = useState<ARB | null>(null);   // null = a new, unsaved ARB
  const [useCaseNumber, setUseCaseNumber] = useState("");
  const { data: reserved = [] } = useReservedNumbers("ARB");
  const reserve = useReserveNumber("ARB");
  const voidNumber = useVoidNumber("ARB");
  const [picked, setPicked] = useState("");
  // A reservation the user holds (the picked one, else the oldest); none = assigned on create.
  const reservedNumber = reserved.find((r) => r.number === picked)?.number ?? reserved[0]?.number ?? "";
  const saveError = (createARB.error ?? updateARB.error) as Error | null;
  const saving = createARB.isPending || updateARB.isPending;

  const ucLabel = (n: string) => {
    const uc = useCases.find((u) => u.use_case_number === n);
    return uc ? `${uc.use_case_number} — ${uc.title}` : n;
  };
  const ucNumberOf = (label: string) => label.split(" — ")[0];

  const loadARB = (a: ARB | null) => {
    setCurrent(a);
    const d = (a?.data ?? {}) as Record<string, unknown>;
    const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
    setUseCaseNumber(a?.use_case_number ?? "");
    setArbName(a?.name ?? "");
    setStatus(a?.status ?? "");
    setScheduleDate(a?.schedule_date ? a.schedule_date.slice(0, 10) : "");
    setOldArbNumber(str("oldArbNumber"));
    setHost(str("host"));
    setDevLead(str("devLead"));
    setDescription(str("description"));
    setPlatform(str("platform"));
    setBusiness(str("business"));
    setDomain(str("domain"));
    setSuggestions(str("suggestions"));
    setAttendees(Array.isArray(d.attendees) ? (d.attendees as string[]) : []);
    setQueueData({ ...QUEUE_DEFAULTS, ...((d.queueData as Record<string, string> | undefined) ?? {}) });
  };

  const setQueueField = (key: string, val: string) =>
    setQueueData((prev) => ({ ...prev, [key]: val }));

  const handleFileDrop = (file: File) => {
    setDfdFile({ name: file.name, size: `${(file.size / 1024).toFixed(1)} KB` });
  };

  const handleSave = () => {
    const data = { oldArbNumber, host, devLead, description, platform, business, domain, attendees, suggestions, queueData };
    const onSuccess = (a: ARB) => {
      setCurrent(a);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    };
    if (current) {
      updateARB.mutate({ id: current.id, name: arbName, status, schedule_date: scheduleDate, data }, { onSuccess });
    } else {
      createARB.mutate({ number: reservedNumber || undefined, use_case_number: useCaseNumber, name: arbName, status, schedule_date: scheduleDate, data }, { onSuccess });
    }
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
            disabled={saving || !arbName.trim() || !useCaseNumber}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 transition-colors hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed font-['Lexend:Regular',_sans-serif]"
          >
            {saved && <Checkmark size={14} />}
            {saving ? "Saving…" : saved ? "Saved" : current ? "Save ARB" : "Create ARB"}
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

        {/* Registry: pick an existing ARB to edit, or start a new one. The number is minted on create. */}
        <div className="flex flex-col gap-4 mb-8 p-4 rounded-xl border border-neutral-800 bg-neutral-950">
          <div className="grid grid-cols-2 gap-4">
            <Field label="ARB" optional>
              <CustomSelect
                placeholder="New ARB"
                options={["New ARB", ...arbs.map((a) => `${a.arb_number} — ${a.name}`)]}
                value={current ? `${current.arb_number} — ${current.name}` : "New ARB"}
                onChange={(label) => loadARB(arbs.find((a) => label.startsWith(a.arb_number + " ")) ?? null)}
              />
            </Field>
            <Field label="Use Case">
              {current ? (
                <div className={`${inputClass} opacity-70`}>{ucLabel(current.use_case_number)}</div>
              ) : (
                <CustomSelect
                  placeholder={useCases.length ? "Select the use case this ARB belongs to" : "Create a use case first"}
                  options={useCases.map((u) => ucLabel(u.use_case_number))}
                  value={useCaseNumber ? ucLabel(useCaseNumber) : ""}
                  onChange={(label) => setUseCaseNumber(ucNumberOf(label))}
                />
              )}
            </Field>
          </div>
          {current ? (
            <p className="text-xs text-green-400 font-['Lexend:Regular',_sans-serif]">
              ARB number: <span className="font-['Lexend:SemiBold',_sans-serif]">{current.arb_number}</span> — pick it under "ARB Number" on the RR Form.
            </p>
          ) : (
            <div className="flex items-center gap-3 flex-wrap text-xs font-['Lexend:Regular',_sans-serif]">
              <span className="text-neutral-500">ARB number</span>
              {reservedNumber ? (
                <>
                  {reserved.length > 1 ? (
                    <select value={reservedNumber} onChange={(e) => setPicked(e.target.value)} className="bg-neutral-900 border border-neutral-800 rounded px-2 py-1 text-sm text-blue-400">
                      {reserved.map((r) => <option key={r.number} value={r.number}>{r.number}</option>)}
                    </select>
                  ) : (
                    <span className="text-sm text-blue-400 font-['Lexend:SemiBold',_sans-serif]">{reservedNumber}</span>
                  )}
                  <span className="text-green-500">reserved for you</span>
                  <button type="button" onClick={() => voidNumber.mutate(reservedNumber)} disabled={voidNumber.isPending}
                    className="ml-auto text-neutral-500 hover:text-red-400 transition-colors">Release</button>
                </>
              ) : (
                <>
                  <span className="text-neutral-600">assigned when you create it</span>
                  <button type="button" onClick={() => reserve.mutate()} disabled={reserve.isPending}
                    className="ml-auto text-blue-400 hover:text-blue-300 transition-colors disabled:opacity-40">
                    {reserve.isPending ? "Reserving…" : "Reserve a number now"}
                  </button>
                </>
              )}
            </div>
          )}
          {saveError && <p className="text-xs text-red-400 font-['Lexend:Regular',_sans-serif]">{saveError.message}</p>}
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
