// A stage transition's `detail` is JSON. A send-back stores the reviewer's flags ({ field: comment }),
// plus a "__snapshot" of what each flagged field held at that moment, so the developer's fix can be
// checked against it. A resubmit (revise -> reviewing) stores { "__resubmit": { flags, responses, snapshot } }
// so the original flags and the developer's per-field answers travel together and the reviewer can compare them.
export interface StageDetail {
  flags: Record<string, string>;
  responses: Record<string, string>;
  snapshot: Record<string, string>;
}

export function parseStageDetail(detail: string | null): StageDetail {
  const empty: StageDetail = { flags: {}, responses: {}, snapshot: {} };
  if (!detail) return empty;
  let parsed: unknown;
  try { parsed = JSON.parse(detail); } catch { return empty; /* plain-text detail, not flags */ }
  if (!parsed || typeof parsed !== "object") return empty;
  const resub = (parsed as { __resubmit?: { flags?: Record<string, string>; responses?: Record<string, string>; snapshot?: Record<string, string> } }).__resubmit;
  if (resub) return { flags: resub.flags ?? {}, responses: resub.responses ?? {}, snapshot: resub.snapshot ?? {} };
  const { __snapshot, ...flags } = parsed as Record<string, unknown> & { __snapshot?: Record<string, string> };
  return { flags: flags as Record<string, string>, responses: {}, snapshot: __snapshot ?? {} };
}
