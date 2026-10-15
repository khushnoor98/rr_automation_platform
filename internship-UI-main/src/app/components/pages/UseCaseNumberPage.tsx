import { useState } from "react";
import { Checkmark } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import { useUseCases, useCreateUseCase, useReservedNumbers, useReserveNumber, useVoidNumber } from "../../../hooks/useRegistry";

const inputClass = `w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2.5 text-sm text-neutral-50 placeholder:text-neutral-600 outline-none focus:border-neutral-600 transition-colors ${font}`;

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className={`block text-xs text-neutral-400 mb-1.5 ${font}`}>
        {label}{required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="mb-4">
      <h2 className={`text-neutral-50 text-sm font-semibold mb-3 ${fontSemi}`}>{title}</h2>
      <div className="h-px bg-neutral-800" />
    </div>
  );
}

export function UseCaseNumberPage() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [businessVertical, setBusinessVertical] = useState("");
  const [platform, setPlatform] = useState("");
  const [link, setLink] = useState("");
  const [acceptanceCriteria, setAcceptanceCriteria] = useState("");
  const [priority, setPriority] = useState("");
  const [pdmOwner, setPdmOwner] = useState("");
  const [businessTeam, setBusinessTeam] = useState("");
  const [createdNumber, setCreatedNumber] = useState<string | null>(null);

  const { data: useCases = [] } = useUseCases();
  const createUseCase = useCreateUseCase();
  const { data: reserved = [] } = useReservedNumbers("UC");
  const reserve = useReserveNumber("UC");
  const voidNumber = useVoidNumber("UC");
  const [picked, setPicked] = useState<string>("");
  // Use the picked reservation if it's still there, else the oldest one; none = assign on create.
  const reservedNumber = reserved.find((r) => r.number === picked)?.number ?? reserved[0]?.number ?? "";

  const reset = () => {
    setTitle(""); setDescription(""); setBusinessVertical(""); setPlatform("");
    setLink(""); setAcceptanceCriteria(""); setPriority(""); setPdmOwner(""); setBusinessTeam("");
  };

  const handleSave = () => {
    createUseCase.mutate(
      {
        number: reservedNumber || undefined,
        title, description, acceptance_criteria: acceptanceCriteria, link,
        business_vertical: businessVertical, platform, priority,
        pdm_owner: pdmOwner, business_team: businessTeam,
      },
      { onSuccess: (uc) => { setCreatedNumber(uc.use_case_number); reset(); } }
    );
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>Use Case Number</h1>
            <p className={`text-neutral-500 text-sm mt-1 ${font}`}>Enter the use case details for this release request</p>
          </div>
          <button
            onClick={handleSave}
            disabled={createUseCase.isPending || !title.trim()}
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${fontSemi}`}
          >
            {createUseCase.isPending ? "Creating…" : "Create Use Case"}
          </button>
        </div>

        {createdNumber && (
          <div className={`flex items-center gap-2 mb-6 px-4 py-3 rounded-lg border border-green-900 bg-green-950/40 text-sm text-green-300 ${font}`}>
            <Checkmark size={16} />
            <span>Created <span className={fontSemi}>{createdNumber}</span> — pick it under "Use Case" on the RR Form.</span>
          </div>
        )}
        {createUseCase.isError && (
          <div className={`mb-6 px-4 py-3 rounded-lg border border-red-900 bg-red-950/40 text-sm text-red-300 ${font}`}>
            {(createUseCase.error as Error).message}
          </div>
        )}

        <SectionHeader title="Use Case Details" />
        <div className="flex flex-col gap-4 mb-6">
          <Field label="Title" required>
            <input
              type="text"
              placeholder="Short title for this use case"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className={`flex items-center gap-3 flex-wrap rounded-lg border border-neutral-800 bg-neutral-950 px-4 py-3 ${font}`}>
            <span className="text-xs text-neutral-500">Use case number</span>
            {reservedNumber ? (
              <>
                {reserved.length > 1 ? (
                  <select value={reservedNumber} onChange={(e) => setPicked(e.target.value)} className="bg-neutral-900 border border-neutral-800 rounded px-2 py-1 text-sm text-blue-400">
                    {reserved.map((r) => <option key={r.number} value={r.number}>{r.number}</option>)}
                  </select>
                ) : (
                  <span className={`text-sm text-blue-400 ${fontSemi}`}>{reservedNumber}</span>
                )}
                <span className="text-[11px] text-green-500">reserved for you</span>
                <button type="button" onClick={() => voidNumber.mutate(reservedNumber)} disabled={voidNumber.isPending}
                  className="ml-auto text-[11px] text-neutral-500 hover:text-red-400 transition-colors">Release</button>
              </>
            ) : (
              <>
                <span className="text-sm text-neutral-600">assigned when you create it</span>
                <button type="button" onClick={() => reserve.mutate()} disabled={reserve.isPending}
                  className="ml-auto text-[11px] text-blue-400 hover:text-blue-300 transition-colors disabled:opacity-40">
                  {reserve.isPending ? "Reserving…" : "Reserve a number now"}
                </button>
              </>
            )}
          </div>
          <Field label="Description">
            <textarea
              placeholder="Describe the use case and its business purpose…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              className={`${inputClass} resize-none`}
            />
          </Field>
          <Field label="Acceptance Criteria">
            <textarea
              placeholder="List the conditions that must be met for this use case to be considered complete…"
              value={acceptanceCriteria}
              onChange={(e) => setAcceptanceCriteria(e.target.value)}
              rows={3}
              className={`${inputClass} resize-none`}
            />
          </Field>
          <Field label="Link / Reference" >
            <input
              type="text"
              placeholder="https://…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="h-px bg-neutral-800 my-6" />

        <SectionHeader title="Classification" />
        <div className="grid grid-cols-3 gap-4 mb-6">
          <Field label="Business Vertical">
            <input
              type="text"
              placeholder="e.g. Retail Banking"
              value={businessVertical}
              onChange={(e) => setBusinessVertical(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Platform">
            <input
              type="text"
              placeholder="e.g. Data Platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Priority">
            <input
              type="text"
              placeholder="High / Medium / Low"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="h-px bg-neutral-800 my-6" />

        <SectionHeader title="Ownership" />
        <div className="grid grid-cols-2 gap-4">
          <Field label="PDM Owner">
            <input
              type="text"
              placeholder="Name or email"
              value={pdmOwner}
              onChange={(e) => setPdmOwner(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Business Team">
            <input
              type="text"
              placeholder="Team name"
              value={businessTeam}
              onChange={(e) => setBusinessTeam(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <div className="h-px bg-neutral-800 my-6" />

        <SectionHeader title={`Existing Use Cases (${useCases.length})`} />
        {useCases.length === 0 ? (
          <p className={`text-sm text-neutral-600 ${font}`}>None yet.</p>
        ) : (
          <div className="border border-neutral-800 rounded-lg overflow-hidden">
            {useCases.map((uc) => (
              <div key={uc.id} className={`flex items-center gap-4 px-4 py-3 border-b border-neutral-800 last:border-0 text-sm ${font}`}>
                <span className={`text-blue-400 w-32 shrink-0 ${fontSemi}`}>{uc.use_case_number}</span>
                <span className="text-neutral-100 flex-1 truncate">{uc.title}</span>
                <span className="text-neutral-500 text-xs shrink-0">{uc.created_by_name}</span>
              </div>
            ))}
          </div>
        )}

        <div className="h-10" />
      </div>
    </div>
  );
}
