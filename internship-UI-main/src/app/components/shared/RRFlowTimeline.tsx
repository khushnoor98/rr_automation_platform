// RRFlowTimeline.tsx
// The whole path an RR takes, as a vertical timeline: Use Case -> ARB -> RR Form -> RR Team -> Privacy -> TOPs.
// Each step shows its owner/number, its status and when it last moved — the same look as the request
// timeline used elsewhere in the portal.

import { Checkmark, InProgress, WarningAltFilled, CircleDash } from "@carbon/icons-react";
import { useRR } from "../../../hooks/useRRs";
import { font, fontSemi } from "../../styles/tokens";
import { formatStamp } from "../../../lib/helpers";

type StepState = "done" | "active" | "revise" | "waiting";

interface Step {
  label: string;
  chip: string;
  state: StepState;
  statusText: string;
  at?: string;
}

const DOT: Record<StepState, string> = {
  done: "bg-green-600 text-white",
  active: "bg-blue-600 text-white",
  revise: "bg-amber-500 text-black",
  waiting: "bg-neutral-800 text-neutral-500 border border-neutral-700",
};
const BADGE: Record<StepState, string> = {
  done: "bg-green-500/15 text-green-400",
  active: "bg-blue-500/15 text-blue-300",
  revise: "bg-amber-500/15 text-amber-300",
  waiting: "bg-neutral-800 text-neutral-500",
};
const ICON: Record<StepState, React.ReactNode> = {
  done: <Checkmark size={16} />,
  active: <InProgress size={16} />,
  revise: <WarningAltFilled size={14} />,
  waiting: <CircleDash size={14} />,
};

const STAGE_LABEL: Record<string, string> = { "rr-team": "RR Team", privacy: "Privacy", tops: "TOPs" };
const STAGE_TEXT: Record<string, string> = {
  approved: "Approved", reviewing: "In review", revise: "Needs revision", pending: "Waiting",
};

export function RRFlowTimeline({ rrId, horizontal = false }: { rrId: string; horizontal?: boolean }) {
  const { data: rr } = useRR(rrId);
  if (!rr) return <p className={`text-neutral-600 text-[12px] px-4 py-6 ${font}`}>Select an RR to see its flow.</p>;

  const steps: Step[] = [];
  const hasUseCase = !!rr.use_case_number;
  steps.push({
    label: "Use Case", chip: rr.use_case_number ?? "Not linked", state: hasUseCase ? "done" : "active",
    statusText: hasUseCase ? "Linked" : "Needed",
  });
  if (rr.rr_type === "normal" || !rr.rr_type) {
    const hasArb = !!rr.arb_number;
    steps.push({
      label: "ARB", chip: rr.arb_number ?? "Not linked", state: hasArb ? "done" : hasUseCase ? "active" : "waiting",
      statusText: hasArb ? "Linked" : hasUseCase ? "Needed" : "Waiting",
    });
  }
  const submitted = rr.stages.some((s) => s.status !== "pending") || ["pending", "in_progress", "completed"].includes(rr.status);
  steps.push({
    label: "RR Form", chip: rr.display_id ?? "Draft", state: submitted ? "done" : "active",
    statusText: submitted ? "Submitted" : "Draft", at: submitted ? formatStamp(rr.created_date) || undefined : undefined,
  });
  // Review stages only exist once the RR is submitted; until then show the path ahead as waiting.
  const stages = rr.stages.length ? rr.stages : ["rr-team", "privacy", "tops"].map((stage_id) => ({ stage_id, status: "pending", updated_at: null as number | null }));
  for (const s of stages) {
    const state: StepState = s.status === "approved" ? "done" : s.status === "reviewing" ? "active" : s.status === "revise" ? "revise" : "waiting";
    steps.push({
      label: STAGE_LABEL[s.stage_id] ?? s.stage_id,
      chip: STAGE_LABEL[s.stage_id] ?? s.stage_id,
      state,
      statusText: STAGE_TEXT[s.status] ?? s.status,
      at: state === "waiting" ? undefined : formatStamp(s.updated_at) || undefined,
    });
  }

  // "You are here": the first step that still needs someone's action
  const currentIdx = steps.findIndex((s) => s.state === "active" || s.state === "revise");
  const current = currentIdx >= 0 ? steps[currentIdx] : undefined;

  if (horizontal) {
    return (
      <div className="px-5 py-4">
        <div className="flex items-center gap-3 mb-4">
          <p className={`text-neutral-400 text-[12px] ${font}`}>
            <span className={`text-neutral-100 ${fontSemi}`}>{rr.display_id ?? "RR"}</span> flow
          </p>
          <p className={`text-[12px] px-3 py-1 rounded-lg border ${current?.state === "revise" ? "border-amber-500/40 bg-amber-500/5 text-amber-300" : "border-blue-500/30 bg-blue-500/5 text-blue-300"} ${font}`}>
            {current ? `Currently at: ${current.label} — ${current.statusText.toLowerCase()}` : "All stages complete"}
          </p>
        </div>
        <ol className="flex">
          {steps.map((st, i) => (
            <li key={`${st.label}-${i}`} className="relative flex-1 min-w-0 flex flex-col items-center text-center px-1">
              {i > 0 && <span className="absolute top-3.5 right-1/2 w-full h-px bg-neutral-800" />}
              <span className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center ${DOT[st.state]}`}>{ICON[st.state]}</span>
              <span className={`mt-2 text-[12px] text-neutral-100 ${fontSemi}`}>{st.label}</span>
              {i === currentIdx && <span className={`mt-1 text-[10px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white ${fontSemi}`}>You are here</span>}
              <span className={`mt-1 text-[10px] px-2 py-0.5 rounded border border-violet-500/40 text-violet-300 bg-violet-500/5 truncate max-w-full ${font}`}>{st.chip}</span>
              <span className={`mt-1 text-[10px] px-1.5 py-0.5 rounded ${BADGE[st.state]} ${fontSemi}`}>{st.statusText}</span>
              {st.at && <span className={`mt-1 text-[10px] text-neutral-600 ${font}`}>{st.at}</span>}
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div className="px-4 py-4">
      <p className={`text-neutral-400 text-[12px] mb-4 ${font}`}>
        <span className={`text-neutral-100 ${fontSemi}`}>{rr.display_id ?? "RR"}</span> flow
      </p>
      <p className={`text-[12px] mb-4 px-3 py-2 rounded-lg border ${current?.state === "revise" ? "border-amber-500/40 bg-amber-500/5 text-amber-300" : "border-blue-500/30 bg-blue-500/5 text-blue-300"} ${font}`}>
        {current
          ? `Currently at: ${current.label} — ${current.statusText.toLowerCase()}`
          : "All stages complete"}
      </p>
      <ol className="relative">
        {steps.map((st, i) => (
          <li key={`${st.label}-${i}`} className="relative flex gap-3 pb-6 last:pb-0">
            {i < steps.length - 1 && <span className="absolute left-[13px] top-7 bottom-0 w-px bg-neutral-800" />}
            <span className={`relative z-10 w-7 h-7 shrink-0 rounded-full flex items-center justify-center ${DOT[st.state]}`}>{ICON[st.state]}</span>
            <div className="min-w-0 pt-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[12px] text-neutral-100 ${fontSemi}`}>{st.label}</span>
                {i === currentIdx && <span className={`text-[10px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white ${fontSemi}`}>You are here</span>}
                <span className={`text-[10px] px-2 py-0.5 rounded border border-violet-500/40 text-violet-300 bg-violet-500/5 truncate max-w-[150px] ${font}`}>{st.chip}</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${BADGE[st.state]} ${fontSemi}`}>{st.statusText}</span>
                {st.at && <span className={`text-[10px] text-neutral-600 ${font}`}>{st.at}</span>}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
