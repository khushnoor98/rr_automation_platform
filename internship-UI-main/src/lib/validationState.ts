// The RR as the validation agent should see it: what is actually saved on the server, grouped
// into the pages the agent's prompt talks about (identifiers, rr-form, rr-document).

import type { ServerRR } from "../hooks/useRRs";

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** `scope` is which review the reviewer is doing; a form review is not sent the RR Document, which does not exist yet. */
export function buildValidationState(rr: ServerRR, scope: "form" | "document" | "all" = "all"): Record<string, unknown> {
  const state: Record<string, unknown> = {
    ...(scope === "all" ? {} : { reviewScope: scope }),
    identifiers: {
      userStoryId: str(rr.user_story_id),
      featureId: str(rr.feature_id),
      useCase: str(rr.use_case_number),
      arbNumber: str(rr.arb_number),
    },
    "rr-form": {
      title: str(rr.title),
      rrType: str(rr.rr_type),
      areaPath: str(rr.area_path),
      iteration: str(rr.iteration),
      taskId: str(rr.task_id),
      deploymentType: str(rr.deployment_type),
      deploymentReasoning: str(rr.deployment_reasoning),
      businessVertical: str(rr.business_vertical),
      platform: str(rr.platform),
      eta: str(rr.eta),
      etaChangeReason: str(rr.eta_change_reason),
      useCases: rr.use_cases.map((u) => u.description),
      estDevEffort: str(rr.est_dev_effort_hours),
      estReleaseEffort: str(rr.est_release_effort_hours),
    },
    ...(scope === "form" ? {} : {
      "rr-document": Object.fromEntries(
        Object.entries(rr.form_data ?? {}).filter(([, v]) => typeof v === "string" && v.trim()),
      ),
    }),
  };
  return state;
}
