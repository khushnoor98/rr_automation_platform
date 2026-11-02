// agentToRR.ts
// Turns what the drafting assistant suggests into an update the RR API will accept.
//
// The assistant only suggests; saving goes through the same PATCH /rrs/:id the forms use, so the
// server's validation, masking and role checks still apply. This file decides which suggested values
// are safe to send, and says why for the ones that are not. It never sends a value it had to guess.

import type { DraftCard } from "./agentTypes";

export const DEPLOYMENT_TYPES = ["automated", "hybrid", "manual"] as const;
export const BUSINESS_VERTICALS = ["retail", "corporate", "institutional", "wealth", "insurance", "other"] as const;
export const PLATFORMS = ["web", "mobile", "api", "backend", "infrastructure", "other"] as const;

export interface ApplyContext {
  /** The brief the user typed: an ID is only trusted if the user wrote it there. */
  brief: string;
  /** Use cases already on the RR, so a new one is added rather than replacing them. */
  existingUseCases: string[];
  /** ARB numbers that exist in the registry. */
  knownArbs: string[];
}

export interface Skipped { label: string; reason: string }

export interface ApplyPlan {
  /** Body for PATCH /rrs/:id; empty when nothing in the card can be saved. */
  patch: Record<string, unknown>;
  /** What will be saved, for showing to the user. */
  saved: { label: string; value: string }[];
  skipped: Skipped[];
}

const WORK_ITEM_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Exact (case-insensitive) match to one of the allowed values; "Automated (CI/CD)" still finds "automated". */
export function matchEnum<T extends string>(raw: string, options: readonly T[]): T | undefined {
  const v = raw.trim().toLowerCase();
  if (!v) return undefined;
  return options.find((o) => o === v) ?? options.find((o) => new RegExp(`\\b${o}\\b`).test(v));
}

function hours(raw: string): number | undefined {
  const v = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(v)) return undefined;
  const n = Number(v);
  return n >= 0 && n <= 100000 ? n : undefined;
}

export function planFromCard(card: DraftCard, ctx: ApplyContext): ApplyPlan {
  const plan: ApplyPlan = { patch: {}, saved: [], skipped: [] };
  const field = (key: string) => card.fields.find((f) => f.key === key);
  const take = (key: string, column: string, value: unknown, shown?: string) => {
    const f = field(key);
    plan.patch[column] = value;
    plan.saved.push({ label: f?.label ?? key, value: shown ?? String(value) });
  };
  const skip = (key: string, reason: string) => plan.skipped.push({ label: field(key)?.label ?? key, reason });
  const text = (key: string) => (field(key)?.value ?? "").trim();

  switch (card.section) {
    case "task_details":
      for (const [key, column] of [["title", "title"], ["area_path", "area_path"], ["iteration", "iteration"]] as const) {
        if (!field(key)) continue;
        if (text(key)) take(key, column, text(key));
        else if (key !== "title") skip(key, "empty, nothing to save");
      }
      break;

    case "identifiers":
      for (const key of ["user_story_id", "feature_id"] as const) {
        const v = text(key);
        if (!v) continue;
        if (!WORK_ITEM_ID.test(v)) skip(key, "not a valid work-item ID");
        else if (!ctx.brief.includes(v)) skip(key, "the AI made this ID up (it is not in your brief). Enter the real one on the RR Form");
        else take(key, key, v);
      }
      if (text("arb_number")) {
        const v = text("arb_number");
        if (ctx.knownArbs.includes(v)) take("arb_number", "arb_number", v);
        else skip("arb_number", "no ARB with this number exists. Create or pick one under Identifiers");
      }
      break;

    case "use_case": {
      const v = text("use_case");
      if (!v) break;
      if (ctx.existingUseCases.some((u) => u.trim() === v)) skip("use_case", "already on the RR");
      else take("use_case", "use_cases", [...ctx.existingUseCases, v], v);
      break;
    }

    case "deployment": {
      const dep = matchEnum(text("deployment_type"), DEPLOYMENT_TYPES);
      if (dep) take("deployment_type", "deployment_type", dep);
      else if (text("deployment_type")) skip("deployment_type", `must be one of: ${DEPLOYMENT_TYPES.join(", ")}`);

      const bv = matchEnum(text("business_vertical"), BUSINESS_VERTICALS);
      if (bv) take("business_vertical", "business_vertical", bv);
      else if (text("business_vertical")) skip("business_vertical", `must be one of: ${BUSINESS_VERTICALS.join(", ")}`);

      const pf = matchEnum(text("platform"), PLATFORMS);
      if (pf) take("platform", "platform", pf);
      else if (text("platform")) skip("platform", `must be one of: ${PLATFORMS.join(", ")}`);
      break;
    }

    case "delivery": {
      const eta = text("eta");
      if (eta) {
        if (!ISO_DATE.test(eta) || Number.isNaN(Date.parse(eta))) skip("eta", "use the format YYYY-MM-DD");
        else if (eta < new Date().toISOString().slice(0, 10)) skip("eta", "this date is in the past. Pick a future date");
        else take("eta", "eta", eta);
      }
      for (const [key, column] of [["est_dev_effort_hours", "est_dev_effort_hours"], ["est_release_effort_hours", "est_release_effort_hours"]] as const) {
        const raw = text(key);
        if (!raw) continue;
        const n = hours(raw);
        if (n !== undefined) take(key, column, n, `${n} h`);
        else skip(key, "must be a number of hours");
      }
      break;
    }
  }
  return plan;
}

/**
 * What the RR Assistant chat extracted for one page, as an RR update. Only the RR Form and Identifiers
 * pages map onto RR fields; the same safety rules as the drafting cards apply.
 */
export function planFromChat(page: string | undefined, fields: Record<string, string | undefined>, ctx: ApplyContext): ApplyPlan {
  const v = (k: string) => (fields[k] ?? "").trim();
  const card = (section: DraftCard["section"], entries: Record<string, [string, string]>): DraftCard => ({
    section, title: section, confidence: "high", accepted: true,
    fields: Object.entries(entries).map(([key, [label, value]]) => ({ key, label, value })),
  });
  const cards: DraftCard[] = [];

  if (page === "rr-form") {
    cards.push(
      card("task_details", { title: ["Title", v("title")] }),
      card("identifiers", { feature_id: ["Feature ID", v("featureId")], arb_number: ["ARB Number", v("arbNumber")] }),
      card("use_case", { use_case: ["Use case summary", v("useCaseSummary")] }),
      card("deployment", { deployment_type: ["Deployment type", v("deploymentType")], business_vertical: ["Business vertical", v("businessVertical")], platform: ["Platform", v("platform")] }),
      card("delivery", { eta: ["ETA", v("eta")] }),
    );
  } else if (page === "identifiers") {
    cards.push(card("identifiers", { user_story_id: ["User Story ID", v("userStoryId")], arb_number: ["ARB Number", v("arbNumber")] }));
  }

  const merged: ApplyPlan = { patch: {}, saved: [], skipped: [] };
  let useCases = ctx.existingUseCases;
  for (const c of cards) {
    const p = planFromCard(c, { ...ctx, existingUseCases: useCases });
    if (Array.isArray(p.patch.use_cases)) useCases = p.patch.use_cases as string[];
    Object.assign(merged.patch, p.patch);
    merged.saved.push(...p.saved);
    merged.skipped.push(...p.skipped);
  }

  // A use case number typed in chat links the RR to a registry use case; the server checks it exists.
  const uc = v("useCase");
  if (page === "rr-form" && uc) {
    if (/^UC-[A-Za-z0-9-]+$/i.test(uc) && ctx.brief.toUpperCase().includes(uc.toUpperCase())) {
      merged.patch.use_case_number = uc.toUpperCase();
      merged.saved.push({ label: "Use case", value: uc.toUpperCase() });
    } else merged.skipped.push({ label: "Use case", reason: "not a UC- number you gave. Pick one under Identifiers" });
  }
  return merged;
}

/** Several cards as one update, so applying a whole draft is one save instead of one per card. */
export function planFromCards(cards: DraftCard[], ctx: ApplyContext): { merged: ApplyPlan; perCard: Map<string, ApplyPlan> } {
  const merged: ApplyPlan = { patch: {}, saved: [], skipped: [] };
  const perCard = new Map<string, ApplyPlan>();
  let useCases = ctx.existingUseCases;
  for (const card of cards) {
    const p = planFromCard(card, { ...ctx, existingUseCases: useCases });
    // a later card must add to the use cases an earlier one just added, not replace them
    if (Array.isArray(p.patch.use_cases)) useCases = p.patch.use_cases as string[];
    perCard.set(card.section, p);
    Object.assign(merged.patch, p.patch);
    merged.saved.push(...p.saved);
    merged.skipped.push(...p.skipped);
  }
  return { merged, perCard };
}
