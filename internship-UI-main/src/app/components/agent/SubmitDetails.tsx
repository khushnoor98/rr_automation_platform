// SubmitDetails.tsx
// The last plain details the submit check needs and the AI can't know: area path, iteration, and who is
// on the team (a developer, a lead and a PDM). Typed by the user, saved through the same PATCH the RR Form uses.
// A card in the assistant's thread, shown once the identifiers are linked and folded once the submit check passes.

import { useState } from "react";
import { useRR, useUpdateRR, useRRGate, type ServerRR } from "../../../hooks/useRRs";
import { font, fontSemi } from "../../styles/tokens";

const input = `bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-100 placeholder:text-neutral-600 outline-none focus:border-neutral-500 ${font}`;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "a@x.com, b@x.com" -> ["a@x.com", "b@x.com"] */
const parseEmails = (s: string) => s.split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean);

function Form({ rr }: { rr: ServerRR }) {
  const updateRR = useUpdateRR();
  const { data: gate } = useRRGate(rr.id);
  const [areaPath, setAreaPath] = useState(rr.area_path ?? "");
  const [iteration, setIteration] = useState(rr.iteration ?? "");
  const [devs, setDevs] = useState((rr.members?.developers ?? []).join(", "));
  const [leads, setLeads] = useState((rr.members?.leads ?? []).join(", "));
  const [pdms, setPdms] = useState((rr.members?.pdms ?? []).join(", "));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [expanded, setExpanded] = useState<boolean | null>(null);

  function save() {
    const members = { developers: parseEmails(devs), leads: parseEmails(leads), pdms: parseEmails(pdms) };
    const tooMany = Object.entries(members).find(([, list]) => list.length > 2);
    if (tooMany) return setMessage({ ok: false, text: `At most 2 people per role (${tooMany[0]}).` });
    const bad = Object.values(members).flat().find((e) => !EMAIL.test(e));
    if (bad) return setMessage({ ok: false, text: `"${bad}" is not a valid email address.` });
    setMessage(null);
    updateRR.mutate(
      { id: rr.id, area_path: areaPath.trim(), iteration: iteration.trim(), members } as Parameters<typeof updateRR.mutate>[0],
      {
        onSuccess: () => setMessage({ ok: true, text: "Saved to the RR." }),
        onError: (e) => setMessage({ ok: false, text: (e as Error).message }),
      },
    );
  }

  const field = (label: string, value: string, set: (v: string) => void, placeholder: string) => (
    <label className="flex flex-col gap-1 min-w-0">
      <span className={`text-[12px] text-neutral-500 ${font}`}>{label}</span>
      <input className={`${input} w-full`} value={value} onChange={(e) => { set(e.target.value); setMessage(null); }} placeholder={placeholder} />
    </label>
  );

  const card = "w-full max-w-[640px] rounded-2xl border border-neutral-800 bg-neutral-900/60 px-4 py-3";
  const ready = !!gate && gate.missing.length === 0;
  // null = follow the data: open while something is missing, folded once the submit check is satisfied
  const showFull = expanded ?? !ready;

  if (!showFull) {
    return (
      <div className={`${card} flex items-center gap-3 flex-wrap`}>
        <span className={`text-[12px] text-green-400 ${fontSemi}`}>✓ Team and setup done</span>
        <span className={`text-[12px] text-neutral-500 ${font}`}>Submit it from the RR Form.</span>
        <button onClick={() => setExpanded(true)} className={`ml-auto text-[12px] text-neutral-500 hover:text-neutral-200 ${font}`}>Edit</button>
      </div>
    );
  }

  return (
    <div className={card}>
      <p className={`text-[13px] text-neutral-100 mb-1 ${fontSemi}`}>Team and setup</p>
      <p className={`text-[12px] text-neutral-500 mb-3 leading-relaxed ${font}`}>
        The last details the submit check needs and I can't know. At most 2 emails per role, separated by commas.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {field("Area path", areaPath, setAreaPath, "Project\\Area")}
        {field("Iteration", iteration, setIteration, "Sprint 25")}
        {field("Developers", devs, setDevs, "dev@company.com")}
        {field("Leads", leads, setLeads, "lead@company.com")}
        {field("PDMs", pdms, setPdms, "pdm@company.com")}
      </div>
      <div className="flex items-center gap-3 mt-3 flex-wrap">
        <button
          onClick={save}
          disabled={updateRR.isPending}
          className={`px-3 py-1.5 rounded-lg text-[12px] text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 ${font}`}
        >
          {updateRR.isPending ? "Saving…" : "Save"}
        </button>
        {message && <span className={`text-[12px] ${message.ok ? "text-green-400" : "text-red-400"} ${font}`}>{message.text}</span>}
        {ready && expanded && (
          <button onClick={() => setExpanded(false)} className={`text-[12px] text-neutral-500 hover:text-neutral-200 ${font}`}>Done</button>
        )}
      </div>
      {gate && gate.missing.length > 0 && (
        <p className={`mt-3 text-[11px] text-amber-300 leading-relaxed ${font}`}>Still needed before this RR can be submitted: {gate.missing.join(", ")}.</p>
      )}
    </div>
  );
}

export function SubmitDetails({ rrId }: { rrId: string }) {
  const { data: rr } = useRR(rrId);
  if (!rr || rr.display_id) return null;
  // comes after the identifiers card: no point asking for the team before the use case and ARB are linked
  const linked = !!rr.use_case_number && ((rr.rr_type ?? "normal") !== "normal" || !!rr.arb_number);
  if (!linked) return null;
  // remount when the RR first loads or is switched, so the fields start from what is saved
  return <Form key={rr.id} rr={rr} />;
}
