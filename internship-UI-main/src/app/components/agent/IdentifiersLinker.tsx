// IdentifiersLinker.tsx
// Links the open RR to a real Use Case and (for a Normal RR) an ARB from the registry, from inside the
// assistant. The submit check needs both, and the AI must never make these numbers up, so the only ways
// in are: pick one that exists, or create a new one after an explicit confirmation.
// Rendered as a card inside the assistant's thread (not a strip above it); it folds to one line once linked.

import { useState } from "react";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";
import { useUseCases, useARBs, useCreateUseCase, useCreateARB } from "../../../hooks/useRegistry";
import { font, fontSemi } from "../../styles/tokens";

const NEW = "__new__";
const select = `bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-100 outline-none focus:border-neutral-500 w-full ${font}`;
const input = `bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-1.5 text-[12px] text-neutral-100 placeholder:text-neutral-600 outline-none focus:border-neutral-500 w-full sm:w-64 ${font}`;

export function IdentifiersLinker({ rrId }: { rrId: string }) {
  const { data: rr } = useRR(rrId);
  const { data: useCases = [] } = useUseCases();
  const { data: arbs = [] } = useARBs();
  const updateRR = useUpdateRR();
  const createUseCase = useCreateUseCase();
  const createARB = useCreateARB();

  const [creating, setCreating] = useState<"uc" | "arb" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // null = follow the data: open while something is still unlinked, folded once both are
  const [expanded, setExpanded] = useState<boolean | null>(null);

  if (!rr || rr.display_id) return null; // once submitted, these are fixed

  const needsArb = (rr.rr_type ?? "normal") === "normal";
  const ucNumber = rr.use_case_number ?? "";
  const arbNumber = rr.arb_number ?? "";
  const arbsForUC = arbs.filter((a) => a.use_case_number === ucNumber);
  const busy = updateRR.isPending || createUseCase.isPending || createARB.isPending;
  const complete = !!ucNumber && (!needsArb || !!arbNumber);
  const showFull = expanded ?? !complete;

  function link(patch: { use_case_number?: string; arb_number?: string }, done: string) {
    updateRR.mutate({ id: rrId, ...patch } as Parameters<typeof updateRR.mutate>[0], {
      onSuccess: () => setMessage({ ok: true, text: done }),
      onError: (e) => setMessage({ ok: false, text: (e as Error).message }),
    });
  }

  function reset() { setCreating(null); setConfirming(false); setName(""); }

  function create() {
    if (creating === "uc") {
      createUseCase.mutate({ title: name.trim() }, {
        onSuccess: (uc) => { reset(); link({ use_case_number: uc.use_case_number }, `Created ${uc.use_case_number} and linked it to this RR.`); },
        onError: (e) => { setConfirming(false); setMessage({ ok: false, text: (e as Error).message }); },
      });
    } else if (creating === "arb") {
      createARB.mutate({ name: name.trim(), use_case_number: ucNumber }, {
        onSuccess: (arb) => { reset(); link({ arb_number: arb.arb_number }, `Created ${arb.arb_number} and linked it to this RR.`); },
        onError: (e) => { setConfirming(false); setMessage({ ok: false, text: (e as Error).message }); },
      });
    }
  }

  const card = "w-full max-w-[640px] rounded-2xl border border-neutral-800 bg-neutral-900/60 px-4 py-3";

  if (!showFull) {
    return (
      <div className={`${card} flex items-center gap-3 flex-wrap`}>
        <span className={`text-[12px] text-green-400 ${fontSemi}`}>✓ Linked</span>
        <span className={`text-[12px] text-neutral-300 ${font}`}>{ucNumber}{needsArb ? ` · ${arbNumber}` : ""}</span>
        <button onClick={() => setExpanded(true)} className={`ml-auto text-[12px] text-neutral-500 hover:text-neutral-200 ${font}`}>Change</button>
      </div>
    );
  }

  return (
    <div className={card}>
      <p className={`text-[13px] text-neutral-100 mb-1 ${fontSemi}`}>Link your use case{needsArb ? " and ARB" : ""}</p>
      <p className={`text-[12px] text-neutral-500 mb-3 leading-relaxed ${font}`}>
        Pick one that exists, or create a new one. I never make these numbers up.
      </p>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className={`text-[12px] text-neutral-500 ${font}`}>Use case</span>
          <select
            className={select}
            value={ucNumber}
            disabled={busy}
            onChange={(e) => {
              setMessage(null);
              if (e.target.value === NEW) { setCreating("uc"); setConfirming(false); setName(""); }
              else { reset(); link({ use_case_number: e.target.value }, e.target.value ? `Linked ${e.target.value}.` : "Use case unlinked."); }
            }}
          >
            <option value="">Not linked</option>
            {useCases.map((u) => <option key={u.id} value={u.use_case_number}>{u.use_case_number} — {u.title}</option>)}
            <option value={NEW}>+ Create a new use case…</option>
          </select>
        </label>

        {needsArb && (
          <label className="flex flex-col gap-1">
            <span className={`text-[12px] text-neutral-500 ${font}`}>ARB</span>
            <select
              className={select}
              value={arbNumber}
              disabled={busy || !ucNumber}
              title={ucNumber ? undefined : "Link a use case first: an ARB belongs to one"}
              onChange={(e) => {
                setMessage(null);
                if (e.target.value === NEW) { setCreating("arb"); setConfirming(false); setName(""); }
                else { reset(); link({ arb_number: e.target.value }, e.target.value ? `Linked ${e.target.value}.` : "ARB unlinked."); }
              }}
            >
              <option value="">Not linked</option>
              {arbsForUC.map((a) => <option key={a.id} value={a.arb_number}>{a.arb_number} — {a.name}</option>)}
              {/* an ARB already on the RR stays selectable even if it belongs to another use case */}
              {arbNumber && !arbsForUC.some((a) => a.arb_number === arbNumber) && <option value={arbNumber}>{arbNumber}</option>}
              <option value={NEW}>+ Create a new ARB…</option>
            </select>
          </label>
        )}

        {message && <span className={`text-[12px] ${message.ok ? "text-green-400" : "text-red-400"} ${font}`}>{message.text}</span>}
        {complete && expanded && (
          <button onClick={() => setExpanded(false)} className={`self-start text-[12px] text-neutral-500 hover:text-neutral-200 ${font}`}>Done</button>
        )}
      </div>

      {creating && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            className={input}
            autoFocus
            value={name}
            disabled={confirming}
            onChange={(e) => setName(e.target.value)}
            placeholder={creating === "uc" ? "Use case title" : "ARB name"}
          />
          {!confirming ? (
            <button
              disabled={!name.trim() || (creating === "arb" && !ucNumber)}
              onClick={() => setConfirming(true)}
              className={`px-3 py-1.5 rounded-lg text-[12px] text-blue-300 border border-blue-500/40 hover:bg-blue-500/10 disabled:opacity-40 ${font}`}
            >
              Create…
            </button>
          ) : (
            <>
              <span className={`text-[12px] text-amber-300 ${font}`}>
                This adds {creating === "uc" ? "a use case" : `an ARB for ${ucNumber}`} named "{name.trim()}" to the shared registry, with a new number, and links it to this RR.
              </span>
              <button disabled={busy} onClick={create} className={`px-3 py-1.5 rounded-lg text-[12px] text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 ${font}`}>
                {busy ? "Creating…" : "Yes, create and link"}
              </button>
            </>
          )}
          <button onClick={reset} className={`px-3 py-1.5 rounded-lg text-[12px] text-neutral-400 hover:text-neutral-200 ${font}`}>Cancel</button>
        </div>
      )}
    </div>
  );
}
