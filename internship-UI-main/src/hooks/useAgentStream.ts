import { useReducer, useCallback, useRef } from "react";
import type { AgentEvent, AgentVM, DraftCard, Phase, RRSection, TimelineEntry } from "../lib/agentTypes";
import { parseSSEFrames } from "../lib/sse";

const INITIAL_VM: AgentVM = {
  phase: "idle",
  timeline: [],
  checkpoints: [],
  contextUsage: null,
  interruptSection: null,
  threadId: "",
  error: null,
  approvalStages: [],
};

type Action =
  | { type: "INIT"; threadId: string }
  | { type: "PHASE"; phase: Phase }
  | { type: "USER_MESSAGE"; text: string }
  | { type: "EVENT"; event: AgentEvent }
  | { type: "RESTORE"; vm: AgentVM }
  | { type: "RESET" }
  | { type: "SET_AUTO_COMPACT"; value: boolean };

function reducer(vm: AgentVM, action: Action): AgentVM {
  switch (action.type) {
    case "INIT":
      return { ...INITIAL_VM, threadId: action.threadId, phase: "streaming" };
    case "PHASE":
      // a new request is starting: whatever failed before is no longer the state of the draft
      return { ...vm, phase: action.phase, error: action.phase === "streaming" ? null : vm.error };
    case "RESTORE":
      return action.vm;
    case "RESET":
      return INITIAL_VM;
    case "USER_MESSAGE":
      return { ...vm, timeline: [...vm.timeline, { kind: "message", role: "user", text: action.text }] };
    case "SET_AUTO_COMPACT":
      return vm.contextUsage
        ? { ...vm, contextUsage: { ...vm.contextUsage, autoCompact: action.value } }
        : vm;
    case "EVENT": {
      const ev = action.event;
      switch (ev.type) {
        case "message.delta": {
          const tl = [...vm.timeline];
          const last = tl[tl.length - 1];
          if (last?.kind === "message" && last.role === "assistant") {
            tl[tl.length - 1] = { ...last, text: last.text + ev.text };
          } else {
            tl.push({ kind: "message", role: "assistant", text: ev.text });
          }
          return { ...vm, timeline: tl };
        }
        case "card.draft":
          return { ...vm, timeline: [...vm.timeline, { kind: "card", card: ev.card }] };
        case "card.updated": {
          const tl = vm.timeline.map<TimelineEntry>(e =>
            e.kind === "card" && e.card.section === ev.section
              ? { kind: "card", card: ev.card }
              : e
          );
          return { ...vm, timeline: tl };
        }
        case "checkpoint.created":
          return { ...vm, checkpoints: [ev.checkpoint, ...vm.checkpoints] };
        case "context.usage":
          return { ...vm, contextUsage: ev.usage };
        case "state.compacted":
          return {
            ...vm,
            checkpoints: vm.checkpoints.map(c =>
              ev.removedCheckpointIds.includes(c.id) ? { ...c, compacted: true } : c
            ),
          };
        case "interrupt":
          return { ...vm, phase: "interrupted", interruptSection: ev.section ?? null };
        case "approvals.routed": {
          // These are the agent's own heuristic pre-checks, not the real approvals (those live in
          // Lakebase and are decided by the reviewers) — worded so they can't be mistaken for them.
          const label = (st: string) => (st === "looks_ok" ? "looks OK" : st);
          const summary = ev.stages.map(s => `${s.name}: ${label(s.state)}`).join(", ");
          return {
            ...vm,
            approvalStages: ev.stages,
            timeline: [...vm.timeline, { kind: "message", role: "assistant", text: `Automated pre-check (not a real approval): ${summary}. Submit the RR to start the actual review.` }],
          };
        }
        case "done":
          return { ...vm, phase: "done", error: null };
        case "error":
          return { ...vm, phase: "error", error: ev.message };
        default:
          return vm;
      }
    }
  }
}

async function* streamFetch(
  path: string,
  body: unknown,
  signal: AbortSignal
): AsyncGenerator<AgentEvent> {
  const token = localStorage.getItem("rr_token");
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-RR-Token": token } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => res.statusText);
    throw new Error(msg);
  }
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const { events, remaining } = parseSSEFrames(buf);
    buf = remaining;
    for (const ev of events) yield ev;
  }
}

export function useAgentStream() {
  const [vm, dispatch] = useReducer(reducer, INITIAL_VM);
  const ctrl = useRef<AbortController | null>(null);
  const lastBriefRef = useRef<{ brief: string; repoRef?: string } | null>(null);
  const threadIdRef = useRef<string>("");
  const autoCompactRef = useRef(true);

  const runStream = useCallback(async (path: string, body: unknown) => {
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    try {
      for await (const ev of streamFetch(path, body, ctrl.current.signal)) {
        dispatch({ type: "EVENT", event: ev });
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== "AbortError") {
        dispatch({ type: "EVENT", event: { type: "error", message: err.message } });
      }
    }
  }, []);

  const start = useCallback((brief: string, repoRef?: string, threadId?: string) => {
    const id = threadId || threadIdRef.current || crypto.randomUUID();
    threadIdRef.current = id;
    lastBriefRef.current = { brief, repoRef };
    dispatch({ type: "INIT", threadId: id });
    runStream("/agents/stream", {
      thread_id: id,
      brief,
      repo_ref: repoRef ?? "",
      auto_compact: autoCompactRef.current,
    });
  }, [runStream]);

  // Put a draft back after the page was left and reopened (the server's graph keeps its own state per thread id).
  // Drop the draft: stop any stream still running and go back to "no draft".
  const discard = useCallback(() => {
    ctrl.current?.abort();
    threadIdRef.current = "";
    lastBriefRef.current = null;
    dispatch({ type: "RESET" });
  }, []);

  const hydrate = useCallback((saved: AgentVM) => {
    threadIdRef.current = saved.threadId;
    dispatch({ type: "RESTORE", vm: saved });
  }, []);

  const replay = useCallback(() => {
    if (lastBriefRef.current) {
      const { brief, repoRef } = lastBriefRef.current;
      threadIdRef.current = crypto.randomUUID();
      dispatch({ type: "INIT", threadId: threadIdRef.current });
      runStream("/agents/stream", {
        thread_id: threadIdRef.current,
        brief,
        repo_ref: repoRef ?? "",
        auto_compact: autoCompactRef.current,
      });
    }
  }, [runStream]);

  const resume = useCallback(
    (decision: { section: RRSection; action: "accept" | "edit"; fields?: { key: string; value: string }[] }) => {
      dispatch({ type: "PHASE", phase: "streaming" });
      runStream("/agents/resume", {
        thread_id: threadIdRef.current,
        ...decision,
        auto_compact: autoCompactRef.current,
      });
    },
    [runStream]
  );

  // NLP follow-up: free text revises the section currently under review
  const sendMessage = useCallback(
    (text: string) => {
      if (!vm.interruptSection) return;
      dispatch({ type: "USER_MESSAGE", text });
      dispatch({ type: "PHASE", phase: "streaming" });
      runStream("/agents/resume", {
        thread_id: threadIdRef.current,
        section: vm.interruptSection,
        action: "message",
        text,
        auto_compact: autoCompactRef.current,
      });
    },
    [runStream, vm.interruptSection]
  );

  const toggleAutoCompact = useCallback(() => {
    autoCompactRef.current = !autoCompactRef.current;
    dispatch({ type: "SET_AUTO_COMPACT", value: autoCompactRef.current });
  }, []);

  const restore = useCallback((checkpointId: string) => {
    dispatch({ type: "PHASE", phase: "streaming" });
    runStream("/agents/restore", { thread_id: threadIdRef.current, checkpoint_id: checkpointId });
  }, [runStream]);

  return { vm, start, replay, resume, sendMessage, restore, hydrate, discard, toggleAutoCompact };
}
