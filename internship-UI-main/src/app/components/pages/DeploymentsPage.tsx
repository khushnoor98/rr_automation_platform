import { useState } from "react";
import { CheckmarkFilled, InProgress, CircleDash } from "@carbon/icons-react";
import { font, fontSemi } from "../../styles/tokens";
import {
  useDeployments, useMarkDeployed, useCompleteStage, STAGE_LABELS,
  type DeploymentRR, type DeploymentStage,
} from "../../../hooks/useDeployments";

// Process steps 13-13c: deployed -> pipeline verification -> entity linking -> data dictionary ->
// validation -> close. Each step has one owning role; only that role (or admin) sees an action.

const STATE_LABEL: Record<DeploymentRR["state"], { text: string; cls: string }> = {
  completed:              { text: "Ready to deploy", cls: "bg-blue-900/30 text-blue-400" },
  in_deployment_followup: { text: "Post-deployment", cls: "bg-orange-900/30 text-orange-400" },
  closed:                 { text: "Closed",          cls: "bg-green-900/30 text-green-400" },
};

function StageIcon({ s }: { s: DeploymentStage }) {
  if (s.status === "done") return <CheckmarkFilled size={16} className="text-green-500" />;
  if (s.status === "in_progress") return <InProgress size={16} className="text-orange-400" />;
  return <CircleDash size={16} className="text-neutral-600" />;
}

function RRCard({ rr }: { rr: DeploymentRR }) {
  const markDeployed = useMarkDeployed();
  const complete = useCompleteStage();
  const error = (markDeployed.error ?? complete.error) as Error | null;
  const badge = STATE_LABEL[rr.state];

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
      <div className="flex items-center gap-3 mb-4">
        <span className={`text-sm text-blue-400 ${fontSemi}`}>{rr.display_id ?? "—"}</span>
        <span className={`text-sm text-neutral-100 flex-1 truncate ${font}`}>{rr.title}</span>
        <span className={`text-[11px] px-2 py-0.5 rounded ${badge.cls} ${font}`}>{badge.text}</span>
        {rr.can_mark_deployed && (
          <button
            onClick={() => markDeployed.mutate(rr.id)}
            disabled={markDeployed.isPending}
            className={`px-3 py-1.5 rounded-lg text-xs text-white bg-blue-600 hover:bg-blue-700 transition-colors disabled:opacity-40 ${fontSemi}`}
          >
            {markDeployed.isPending ? "Working…" : "Mark deployed"}
          </button>
        )}
      </div>

      {rr.stages.length === 0 ? (
        <p className={`text-xs text-neutral-600 ${font}`}>
          {rr.state === "completed" ? "All approvals are in. TOPs marks the RR deployed to start the follow-up steps." : "No follow-up steps."}
        </p>
      ) : (
        <div className="flex flex-col">
          {rr.stages.map((s) => {
            const meta = STAGE_LABELS[s.stage_id];
            return (
              <div key={s.stage_id} className="flex items-center gap-3 py-2 border-b border-neutral-800 last:border-0">
                <StageIcon s={s} />
                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${s.status === "pending" ? "text-neutral-500" : "text-neutral-100"} ${font}`}>{meta.label}</p>
                  <p className={`text-[11px] text-neutral-600 ${font}`}>
                    {meta.owner}{s.status === "done" && s.updated_by_name ? ` · done by ${s.updated_by_name}` : ""}
                  </p>
                </div>
                {s.can_act && (
                  <button
                    onClick={() => complete.mutate({ rrId: rr.id, stageId: s.stage_id })}
                    disabled={complete.isPending}
                    className={`px-3 py-1.5 rounded-lg text-xs text-white bg-green-700 hover:bg-green-600 transition-colors disabled:opacity-40 ${fontSemi}`}
                  >
                    {complete.isPending ? "Saving…" : "Mark done"}
                  </button>
                )}
                {s.status === "in_progress" && !s.can_act && (
                  <span className={`text-[11px] text-orange-400 ${font}`}>waiting on {meta.owner}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {error && <p className={`mt-3 text-xs text-red-400 ${font}`}>{error.message}</p>}
    </div>
  );
}

export function DeploymentsPage() {
  const { data = [], isLoading } = useDeployments();
  const [onlyMine, setOnlyMine] = useState(false);
  const mine = (rr: DeploymentRR) => rr.can_mark_deployed || rr.stages.some((s) => s.can_act);
  const shown = onlyMine ? data.filter(mine) : data;

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#000000]">
      <div className="px-8 py-8 max-w-4xl">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className={`text-neutral-50 text-2xl font-semibold ${fontSemi}`}>Deployments</h1>
            <p className={`text-neutral-500 text-sm mt-1 ${font}`}>Approved RRs, their post-deployment steps, and who is up next</p>
          </div>
          <div className="flex gap-1 bg-neutral-900 rounded-xl p-1">
            {([false, true] as const).map((v) => (
              <button key={String(v)} onClick={() => setOnlyMine(v)}
                className={`px-4 py-1.5 rounded-lg text-xs transition-colors ${font} ${onlyMine === v ? "bg-neutral-700 text-neutral-50" : "text-neutral-500 hover:text-neutral-300"}`}>
                {v ? "Needs my action" : "All"}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <p className={`text-sm text-neutral-600 ${font}`}>Loading…</p>
        ) : shown.length === 0 ? (
          <p className={`text-sm text-neutral-600 ${font}`}>
            {onlyMine ? "Nothing is waiting on you." : "No RR has finished its approvals yet."}
          </p>
        ) : (
          <div className="flex flex-col gap-4">{shown.map((rr) => <RRCard key={rr.id} rr={rr} />)}</div>
        )}
      </div>
    </div>
  );
}
