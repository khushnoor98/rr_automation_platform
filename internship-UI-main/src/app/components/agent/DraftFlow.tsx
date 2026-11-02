// DraftFlow.tsx
// The section-by-section AI draft, living inside the RR Assistant's conversation instead of in a mode of
// its own. The chat starts it when the user sends a description of the release (see FormAssistantView), then draft cards (accept or edit, ask for a change in
// plain English, apply to the RR) as the agent produces them. Backed by /agents/stream and /agents/resume.
//
// Nothing here writes to the RR until the user presses Apply: the agent only suggests, and applying goes
// through the same PATCH /rrs/:id the forms use (see lib/agentToRR.ts for what is safe to send).

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DraftCard, type ApplyState, type PickerRow } from "./DraftCard";
import { useRR, useUpdateRR } from "../../../hooks/useRRs";
import { useARBs, useUseCases } from "../../../hooks/useRegistry";
import { planFromCard, planFromCards } from "../../../lib/agentToRR";
import { previousValues } from "../../../lib/rrUndo";
import { useAgentStream } from "../../../hooks/useAgentStream";
import { inputClass, font, fontSemi } from "../../styles/tokens";
import type { RRSection, AgentVM, DraftCard as DraftCardData } from "../../../lib/agentTypes";

export function DraftFlow({ rrId, wide, chatContext = "", request, onDiscard, controlsSlot }: { rrId: string; wide?: boolean; chatContext?: string; request?: { n: number; text: string } | null; onDiscard?: () => void; controlsSlot?: HTMLElement | null }) {
  const { vm, start, resume, sendMessage, hydrate, discard } = useAgentStream();
  const [brief, setBrief] = useState("");
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  // What each RR column held before this draft first changed it, so a discard can put it back.
  const [appliedPrev, setAppliedPrev] = useState<Record<string, unknown>>({});
  const [discardError, setDiscardError] = useState<string | null>(null);
  const { data: rr } = useRR(rrId);
  const { data: arbs = [] } = useARBs();
  const { data: useCases = [] } = useUseCases();
  // Use case / ARB picked from the registry in the identifiers card; untouched = what the RR already has.
  const [picked, setPicked] = useState<{ use_case_number?: string; arb_number?: string }>({});
  const updateRR = useUpdateRR();
  const [applyStates, setApplyStates] = useState<Partial<Record<RRSection, ApplyState>>>({});
  // Edits made to a card's fields before it is accepted: held locally and sent with the accept, since each
  // resume() advances the graph past the current section's interrupt (see review_loop_node in graph.py).
  const [pendingEdits, setPendingEdits] = useState<Record<string, Record<string, string>>>({});
  const endRef = useRef<HTMLDivElement>(null);

  // The draft is kept per RR, so leaving the page (to the RR Form, say) and coming back shows the same cards,
  // what was applied, and the use case / ARB picked. The agent's own state lives on the server under the RR's id.
  const storeKey = `rr_assistant_draft:${rrId}`;
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) ?? "null") as
        | { vm: AgentVM; applyStates: Partial<Record<RRSection, ApplyState>>; pendingEdits: Record<string, Record<string, string>>; picked: { use_case_number?: string; arb_number?: string }; brief: string; appliedPrev?: Record<string, unknown> }
        | null;
      if (!saved?.vm || saved.vm.phase === "idle") return;
      let v = saved.vm;
      if (v.phase === "streaming") {
        // the page was left mid-draft: show the cards that did arrive and let the user carry on from the first unaccepted one
        const cards = v.timeline.flatMap((e) => (e.kind === "card" ? [e.card] : []));
        const next = cards.find((c) => !c.accepted);
        if (cards.length) v = { ...v, phase: next ? "interrupted" : "done", interruptSection: next?.section ?? null };
        else { handleStart(saved.brief); return; }   // nothing arrived: run it again from the same brief
      }
      hydrate(v);
      setApplyStates(saved.applyStates ?? {});
      setPendingEdits(saved.pendingEdits ?? {});
      setPicked(saved.picked ?? {});
      setBrief(saved.brief ?? "");
      setAppliedPrev(saved.appliedPrev ?? {});
    } catch {
      // unreadable saved draft: start without it
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!restored.current || vm.phase === "idle") return;
    try {
      localStorage.setItem(storeKey, JSON.stringify({ vm, applyStates, pendingEdits, picked, brief, appliedPrev }));
    } catch {
      // storage full or blocked: the draft just won't survive leaving the page
    }
  }, [vm, applyStates, pendingEdits, picked, brief, appliedPrev]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (vm.phase !== "idle") endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [vm.timeline.length, vm.phase]);

  // The brief is what the user says in the launcher plus what they already told the assistant, and the use
  // case / ARB already linked to this RR (real registry numbers, so a draft card may repeat them).
  const linked = [rr?.use_case_number, rr?.arb_number].filter(Boolean).join(" ");
  const fullBrief = [chatContext, brief === chatContext ? "" : brief, linked && `Already linked to this RR: ${linked}`].filter(Boolean).join("\n");

  const needsArb = (rr?.rr_type ?? "normal") === "normal";
  const ucValue = picked.use_case_number ?? rr?.use_case_number ?? "";
  const arbValue = picked.arb_number ?? rr?.arb_number ?? "";
  const pickers: PickerRow[] = [
    {
      key: "use_case_number", label: "Use Case", value: ucValue,
      options: useCases.map((u) => ({ value: u.use_case_number, label: `${u.use_case_number} — ${u.title}` })),
      // changing the use case clears an ARB that belonged to the old one
      onChange: (v) => setPicked((p) => ({ ...p, use_case_number: v, arb_number: "" })),
      hint: "Pick one that exists. To create a new one, use the Link card at the top of the chat.",
    },
    ...(needsArb ? [{
      key: "arb_number", label: "ARB Number", value: arbValue,
      options: arbs.filter((a) => a.use_case_number === ucValue).map((a) => ({ value: a.arb_number, label: `${a.arb_number} — ${a.name}` })),
      onChange: (v: string) => setPicked((p) => ({ ...p, arb_number: v })),
      disabled: !ucValue,
      hint: ucValue ? undefined : "Choose a use case first: an ARB belongs to one.",
    }] : []),
  ];

  // The agent has no say over these two numbers: its own ARB text is dropped, and what the user picked is saved.
  const withoutAgentIds = (c: DraftCardData) =>
    c.section === "identifiers" ? { ...c, fields: c.fields.filter((f) => f.key !== "arb_number" && f.key !== "use_case_number") } : c;
  const pickedPatch = () => {
    const patch: Record<string, unknown> = {};
    const saved: { label: string; value: string }[] = [];
    if (picked.use_case_number !== undefined && picked.use_case_number !== (rr?.use_case_number ?? "")) {
      patch.use_case_number = picked.use_case_number;
      saved.push({ label: "Use Case", value: picked.use_case_number || "unlinked" });
    }
    if (picked.arb_number !== undefined && picked.arb_number !== (rr?.arb_number ?? "")) {
      patch.arb_number = picked.arb_number;
      saved.push({ label: "ARB Number", value: picked.arb_number || "unlinked" });
    }
    return { patch, saved };
  };

  const ctx = () => ({
    brief: fullBrief,
    existingUseCases: (rr?.use_cases ?? []).map((u) => u.description),
    knownArbs: arbs.map((a) => a.arb_number),
  });

  function handleStart(text: string) {
    setBrief(text);
    // the chat message that triggered this is already part of chatContext
    const said = chatContext.endsWith(text) ? chatContext : [chatContext, text].filter(Boolean).join("\n");
    start([said, linked && `Already linked to this RR: ${linked}`].filter(Boolean).join("\n"), "", rrId);
  }

  // The chat sends a new request each time the user asks for a draft.
  const handled = useRef(0);
  useEffect(() => {
    if (request && request.n !== handled.current) {
      handled.current = request.n;
      handleStart(request.text);
    }
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  // Called just before a save: keeps the FIRST value seen per column, so applying twice still undoes to the original.
  function rememberPrev(columns: string[]) {
    if (!rr || columns.length === 0) return;
    setAppliedPrev((p) => ({ ...previousValues(rr, columns), ...p }));
  }

  const undoable = Object.keys(appliedPrev);

  // Throws the draft away. With `undo`, the RR fields this draft changed also go back to what they were.
  function handleDiscard(undo = false) {
    setDiscardError(null);
    if (undo && undoable.length) {
      updateRR.mutate({ id: rrId, ...appliedPrev } as Parameters<typeof updateRR.mutate>[0], {
        onSuccess: () => finishDiscard(),
        onError: (e) => setDiscardError(`Couldn't undo the applied fields: ${(e as Error).message}`),
      });
      return;
    }
    finishDiscard();
  }

  function finishDiscard() {
    setAppliedPrev({});
    discard();
    try { localStorage.removeItem(storeKey); } catch { /* nothing to remove */ }
    setApplyStates({});
    setPendingEdits({});
    setPicked({});
    setBrief("");
    setConfirmingDiscard(false);
    onDiscard?.();
  }

  function handleEdit(section: RRSection, key: string, value: string) {
    setPendingEdits((prev) => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
  }

  function handleAccept(section: RRSection) {
    const edits = pendingEdits[section];
    const fields = edits ? Object.entries(edits).map(([key, value]) => ({ key, value })) : undefined;
    resume({ section, action: fields?.length ? "edit" : "accept", fields });
    setPendingEdits((prev) => {
      const next = { ...prev };
      delete next[section];
      return next;
    });
  }

  // Saves one accepted card into the RR.
  function handleApply(section: RRSection) {
    const card = [...vm.timeline].reverse().flatMap((e) => (e.kind === "card" && e.card.section === section ? [e.card] : []))[0];
    if (!card) return;
    const plan = planFromCard(withoutAgentIds(card), ctx());
    if (section === "identifiers") {
      const extra = pickedPatch();
      Object.assign(plan.patch, extra.patch);
      plan.saved.push(...extra.saved);
    }
    rememberPrev(Object.keys(plan.patch));
    if (Object.keys(plan.patch).length === 0) {
      setApplyStates((s) => ({ ...s, [section]: { status: "saved", saved: [], skipped: plan.skipped.length ? plan.skipped : [{ label: card.title, reason: "nothing to save in this card" }] } }));
      return;
    }
    setApplyStates((s) => ({ ...s, [section]: { status: "saving", saved: [], skipped: [] } }));
    updateRR.mutate({ id: rrId, ...plan.patch } as Parameters<typeof updateRR.mutate>[0], {
      onSuccess: () => setApplyStates((s) => ({ ...s, [section]: { status: "saved", saved: plan.saved, skipped: plan.skipped } })),
      onError: (err) => setApplyStates((s) => ({ ...s, [section]: { status: "error", saved: [], skipped: plan.skipped, error: (err as Error).message } })),
    });
  }

  // The latest version of each section's card, once accepted.
  const acceptedCards = [...new Map(
    vm.timeline.flatMap((e) => (e.kind === "card" && e.card.accepted ? [[e.card.section, e.card] as const] : [])),
  ).values()];

  // Every accepted card in ONE save (each save is several round trips to the database).
  function handleApplyAll() {
    const { merged, perCard } = planFromCards(acceptedCards.map(withoutAgentIds), ctx());
    if (acceptedCards.some((c) => c.section === "identifiers")) {
      const extra = pickedPatch();
      Object.assign(merged.patch, extra.patch);
      perCard.get("identifiers")?.saved.push(...extra.saved);
    }
    const setAll = (make: (p: { saved: { label: string; value: string }[]; skipped: { label: string; reason: string }[] }) => ApplyState) =>
      setApplyStates((s) => ({ ...s, ...Object.fromEntries(acceptedCards.map((c) => [c.section, make(perCard.get(c.section)!)])) }));
    rememberPrev(Object.keys(merged.patch));
    if (Object.keys(merged.patch).length === 0) {
      setAll((p) => ({ status: "saved", saved: [], skipped: p.skipped.length ? p.skipped : [{ label: "Nothing", reason: "nothing to save in these cards" }] }));
      return;
    }
    setAll(() => ({ status: "saving", saved: [], skipped: [] }));
    updateRR.mutate({ id: rrId, ...merged.patch } as Parameters<typeof updateRR.mutate>[0], {
      onSuccess: () => setAll((p) => ({ status: "saved", saved: p.saved, skipped: p.skipped })),
      onError: (err) => setAll((p) => ({ status: "error", saved: [], skipped: p.skipped, error: (err as Error).message })),
    });
  }

  const width = wide ? "w-full max-w-[75%]" : "w-full";

  // Nothing to show until the chat starts a draft.
  // The button stays in the top bar even with no draft, greyed out, so it is clear where it lives.
  if (vm.phase === "idle") {
    return controlsSlot
      ? createPortal(
          <button
            disabled
            title="No AI draft yet. Paste a description of the release into the chat to start one."
            className="ml-1 text-[12px] px-2.5 py-1.5 rounded-lg border border-neutral-900 text-neutral-700 cursor-not-allowed whitespace-nowrap"
          >
            Discard draft
          </button>,
          controlsSlot,
        )
      : null;
  }

  const discardControl = (
    <>
      <button
        onClick={() => { setConfirmingDiscard((c) => !c); setDiscardError(null); }}
        className="ml-1 text-[12px] px-2.5 py-1.5 rounded-lg border border-neutral-800 text-neutral-400 hover:text-red-400 hover:border-red-900 transition-colors whitespace-nowrap"
      >
        Discard draft
      </button>
      {confirmingDiscard && (
        <div className="absolute right-0 top-full mt-2 z-30 w-72 rounded-xl border border-neutral-700 bg-neutral-900 p-3 shadow-2xl text-[12px]">
          <p className="text-amber-300 leading-relaxed mb-3">
            {undoable.length
              ? `${undoable.length} field${undoable.length === 1 ? "" : "s"} from this draft are already on the RR.`
              : "Nothing from this draft has been applied to the RR yet."}
          </p>
          <div className="flex flex-col gap-2">
            {undoable.length > 0 && (
              <button onClick={() => handleDiscard(true)} disabled={updateRR.isPending} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white disabled:opacity-50">
                {updateRR.isPending ? "Undoing…" : "Discard and undo them on the RR"}
              </button>
            )}
            <button onClick={() => handleDiscard(false)} className="px-3 py-1.5 rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800">
              {undoable.length ? "Discard cards only (keep them on the RR)" : "Discard the cards"}
            </button>
            <button onClick={() => setConfirmingDiscard(false)} className="px-3 py-1.5 rounded-lg text-neutral-400 hover:text-neutral-200">Keep the draft</button>
          </div>
          {discardError && <p className="mt-2 text-red-400 leading-relaxed">{discardError}</p>}
        </div>
      )}
    </>
  );

  // ── Running: messages and cards from the agent, in the same thread ──
  let cardNo = 0;
  return (
    <div className={`${width} flex flex-col gap-3 ${font}`}>
      <p className="text-[11px] uppercase tracking-wide text-neutral-600">AI draft</p>
      {/* Discard lives in the assistant's top bar (next to the form progress), so it is in view however far you scroll. */}
      {controlsSlot && createPortal(discardControl, controlsSlot)}

      {vm.timeline.map((entry, i) => {
        if (entry.kind === "message") {
          const isUser = entry.role === "user";
          return (
            <div key={i} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                isUser ? "bg-blue-600 text-white rounded-tr-sm" : "bg-neutral-900 border border-neutral-800 text-neutral-200 rounded-tl-sm"
              }`}>
                {entry.text}
              </div>
            </div>
          );
        }
        cardNo++;
        return (
          <DraftCard
            key={i}
            card={entry.card}
            index={cardNo}
            onAccept={handleAccept}
            onEdit={handleEdit}
            apply={applyStates[entry.card.section]}
            onApply={handleApply}
            pickers={entry.card.section === "identifiers" ? pickers : undefined}
            busy={vm.phase === "streaming"}
            onRevise={vm.phase === "interrupted" && vm.interruptSection === entry.card.section ? (_s, text) => sendMessage(text) : undefined}
          />
        );
      })}

      {acceptedCards.length >= 2 && (
        <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 px-4 py-2.5 flex items-center justify-between gap-3">
          <span className="text-xs text-neutral-400">
            {acceptedCards.length} sections accepted.{" "}
            {acceptedCards.every((c) => applyStates[c.section]?.status === "saved")
              ? "All applied to the RR."
              : acceptedCards.some((c) => applyStates[c.section]?.status === "saved")
                ? "Some are saved to the RR."
                : "Nothing is saved to the RR yet."}
          </span>
          <button
            onClick={handleApplyAll}
            disabled={updateRR.isPending}
            className="px-3 py-1.5 rounded-lg text-xs text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 transition-colors shrink-0"
          >
            {updateRR.isPending ? "Saving…" : "Apply all accepted to RR"}
          </button>
        </div>
      )}

      {vm.phase === "interrupted" && <p className="text-center text-neutral-600 text-xs">Waiting for your review: accept or edit the card above.</p>}
      {vm.phase === "streaming" && (
        <div className="flex gap-1 px-1 py-1">
          <span className="w-1.5 h-1.5 rounded-full bg-neutral-600 animate-bounce [animation-delay:0ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-neutral-600 animate-bounce [animation-delay:150ms]" />
          <span className="w-1.5 h-1.5 rounded-full bg-neutral-600 animate-bounce [animation-delay:300ms]" />
        </div>
      )}
      {vm.phase === "done" && (
        <p className="text-xs text-green-400">Draft complete. Apply what you want to keep, then use the bars above to finish the team and identifiers.</p>
      )}
      {vm.error && <div className="rounded-lg px-4 py-2.5 bg-red-900/20 border border-red-800/40 text-red-400 text-sm">{vm.error}</div>}
      <div ref={endRef} />
    </div>
  );
}
