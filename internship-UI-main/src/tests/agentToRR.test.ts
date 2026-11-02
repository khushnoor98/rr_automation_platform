import { describe, it, expect } from "vitest";
import { planFromCard, matchEnum } from "../lib/agentToRR";
import type { DraftCard } from "../lib/agentTypes";

const card = (section: DraftCard["section"], fields: Record<string, string>): DraftCard => ({
  section, title: section, confidence: "high", accepted: true,
  fields: Object.entries(fields).map(([key, value]) => ({ key, label: key, value })),
});
const ctx = { brief: "Add a dark mode toggle", existingUseCases: [] as string[], knownArbs: ["ARB-2026-001"] };

describe("matchEnum", () => {
  it("finds the allowed value inside the agent's wording", () => {
    expect(matchEnum("Automated (CI/CD)", ["automated", "hybrid", "manual"])).toBe("automated");
    expect(matchEnum("Retail", ["retail", "wealth"])).toBe("retail");
  });
  it("returns nothing for a value that is not allowed", () => {
    expect(matchEnum("Databricks", ["web", "mobile", "api", "backend", "infrastructure", "other"])).toBeUndefined();
    expect(matchEnum("", ["web"])).toBeUndefined();
  });
});

describe("planFromCard", () => {
  it("saves a task details card as columns and skips blanks", () => {
    const p = planFromCard(card("task_details", { title: "Dark mode", area_path: "", iteration: "Sprint 3" }), ctx);
    expect(p.patch).toEqual({ title: "Dark mode", iteration: "Sprint 3" });
    expect(p.skipped.map((s) => s.label)).toEqual(["area_path"]);
  });
  it("never saves a work-item ID the user did not write", () => {
    const p = planFromCard(card("identifiers", { user_story_id: "US-1234", feature_id: "FEAT-9", arb_number: "" }), { ...ctx, brief: "Work on FEAT-9 dark mode" });
    expect(p.patch).toEqual({ feature_id: "FEAT-9" });
    expect(p.skipped.map((s) => s.label)).toEqual(["user_story_id"]);
  });
  it("saves an ARB only if it exists in the registry", () => {
    expect(planFromCard(card("identifiers", { arb_number: "ARB-2026-001" }), ctx).patch).toEqual({ arb_number: "ARB-2026-001" });
    expect(planFromCard(card("identifiers", { arb_number: "ARB-2026-777" }), ctx).patch).toEqual({});
  });
  it("adds a use case without dropping the existing ones", () => {
    const p = planFromCard(card("use_case", { use_case: "Lets users pick a theme" }), { ...ctx, existingUseCases: ["Old one"] });
    expect(p.patch).toEqual({ use_cases: ["Old one", "Lets users pick a theme"] });
    expect(planFromCard(card("use_case", { use_case: "Old one" }), { ...ctx, existingUseCases: ["Old one"] }).patch).toEqual({});
  });
  it("normalises deployment values and refuses ones the database would reject", () => {
    const p = planFromCard(card("deployment", { deployment_type: "Automated (CI/CD)", business_vertical: "Retail", platform: "Databricks" }), ctx);
    expect(p.patch).toEqual({ deployment_type: "automated", business_vertical: "retail" });
    expect(p.skipped.map((s) => s.label)).toEqual(["platform"]);
  });
  it("saves hours as numbers and rejects text like '3 days'", () => {
    const p = planFromCard(card("delivery", { eta: "2999-11-15", est_dev_effort_hours: "24", est_release_effort_hours: "3 days" }), ctx);
    expect(p.patch).toEqual({ eta: "2999-11-15", est_dev_effort_hours: 24 });
    expect(p.skipped.map((s) => s.label)).toEqual(["est_release_effort_hours"]);
  });
  it("rejects an ETA that is already in the past", () => {
    const p = planFromCard(card("delivery", { eta: "2024-10-25" }), ctx);
    expect(p.patch).toEqual({});
    expect(p.skipped[0].reason).toMatch(/past/);
  });
  it("rejects a badly formatted date", () => {
    expect(planFromCard(card("delivery", { eta: "15 Nov" }), ctx).patch).toEqual({});
  });
});

import { planFromChat } from "../lib/agentToRR";

describe("planFromChat", () => {
  const chatCtx = { brief: "Feature FT-123, ETA 2999-01-02, use UC-2026-001", existingUseCases: [] as string[], knownArbs: [] as string[] };
  it("saves the RR Form fields the chat extracted, in database terms", () => {
    const p = planFromChat("rr-form", { title: "Dark mode", deploymentType: "automated", businessVertical: "retail", platform: "web", eta: "2999-01-02", featureId: "FT-123", useCase: "UC-2026-001" }, chatCtx);
    expect(p.patch).toEqual({ title: "Dark mode", deployment_type: "automated", business_vertical: "retail", platform: "web", eta: "2999-01-02", feature_id: "FT-123", use_case_number: "UC-2026-001" });
  });
  it("refuses values the chat made up or the database does not allow", () => {
    const p = planFromChat("rr-form", { platform: "kafka", businessVertical: "cards", featureId: "FT-999", useCase: "UC-1" }, chatCtx);
    expect(p.patch).toEqual({});
    expect(p.skipped.map((s) => s.label).sort()).toEqual(["Business vertical", "Feature ID", "Platform", "Use case"]);
  });
  it("does not save pages that have no RR fields", () => {
    expect(planFromChat("rr-document", { background: "x" }, chatCtx).patch).toEqual({});
    expect(planFromChat("source-approval", { sourceTable: "a.b" }, chatCtx).patch).toEqual({});
  });
});

import { planFromCards } from "../lib/agentToRR";

describe("planFromCards", () => {
  it("turns a whole draft into one update", () => {
    const { merged, perCard } = planFromCards([
      card("task_details", { title: "Dark mode" }),
      card("deployment", { deployment_type: "automated", business_vertical: "retail", platform: "web" }),
      card("delivery", { eta: "2999-01-01", est_dev_effort_hours: "24" }),
    ], ctx);
    expect(merged.patch).toEqual({ title: "Dark mode", deployment_type: "automated", business_vertical: "retail", platform: "web", eta: "2999-01-01", est_dev_effort_hours: 24 });
    expect(perCard.get("deployment")?.saved).toHaveLength(3);
  });
  it("keeps one card's skips attached to that card", () => {
    const { perCard } = planFromCards([card("deployment", { platform: "Databricks" })], ctx);
    expect(perCard.get("deployment")?.skipped.map((s) => s.label)).toEqual(["platform"]);
  });
});
