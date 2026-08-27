import { describe, it, expect } from "vitest";
import { getSidebarContent } from "../app/components/sidebar/sidebarConfig";

// These tests cover pure routing logic — no rendering, no DOM, no mocks.
// If these break, the sidebar sends users to the wrong pages.

describe("getSidebarContent — rr-manager", () => {
  it("returns RR Manager title with Management section", () => {
    const content = getSidebarContent("tasks", "rr-manager");
    expect(content.title).toBe("RR Manager");
    expect(content.sections).toHaveLength(1);
    expect(content.sections[0].title).toBe("Management");
  });

  it("includes RR Status and Release Pipeline items", () => {
    const { sections } = getSidebarContent("tasks", "rr-manager");
    const labels = sections[0].items.map((i) => i.label);
    expect(labels).toContain("RR Status");
    expect(labels).toContain("Release Pipeline");
  });
});

describe("getSidebarContent — developer (tasks)", () => {
  it("returns RR Task View title", () => {
    const content = getSidebarContent("tasks", "developer", "normal");
    expect(content.title).toBe("RR Task View");
  });

  it("has Approvals and Identifiers sections under Task Sections", () => {
    const { sections } = getSidebarContent("tasks", "developer", "normal");
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const labels = taskSection.items.map((i) => i.label);
    expect(labels).toContain("Approvals");
    expect(labels).toContain("Identifiers");
    expect(labels).toContain("RR Form");
    expect(labels).toContain("RR Document");
  });

  it("routes RR Document to rr-document-full for normal RR", () => {
    const { sections } = getSidebarContent("tasks", "developer", "normal");
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const docItem = taskSection.items.find((i) => i.label === "RR Document");
    expect(docItem?.page).toBe("rr-document-full");
  });

  it("routes RR Document to minor-rr for minor RR", () => {
    const { sections } = getSidebarContent("tasks", "developer", "minor");
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const docItem = taskSection.items.find((i) => i.label === "RR Document");
    expect(docItem?.page).toBe("minor-rr");
  });

  it("routes RR Document to bug-fix-rr for bug-fix RR", () => {
    const { sections } = getSidebarContent("tasks", "developer", "bug-fix");
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const docItem = taskSection.items.find((i) => i.label === "RR Document");
    expect(docItem?.page).toBe("bug-fix-rr");
  });
});

describe("getSidebarContent — developer (dashboard)", () => {
  it("returns Dashboard title with RR Management section", () => {
    const content = getSidebarContent("dashboard", "developer");
    expect(content.title).toBe("Dashboard");
    const labels = content.sections[0].items.map((i) => i.label);
    expect(labels).toContain("Task Manager");
    expect(labels).toContain("My Teams");
    expect(labels).toContain("My Approvals");
  });
});

describe("getSidebarContent — rr-team (tasks)", () => {
  it("includes RR Form for rr-team role", () => {
    const { sections } = getSidebarContent("tasks", "rr-team");
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const labels = taskSection.items.map((i) => i.label);
    expect(labels).toContain("RR Form");
  });

  it("does NOT include RR Form for privacy role", () => {
    const { sections } = getSidebarContent("tasks", "privacy");
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const labels = taskSection.items.map((i) => i.label);
    expect(labels).not.toContain("RR Form");
  });
});

describe("getSidebarContent — Approvals children", () => {
  function getApprovalItems(role: "developer" | "pdm") {
    const { sections } = getSidebarContent("tasks", role, "normal");
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const approvalsItem = taskSection.items.find((i) => i.label === "Approvals")!;
    return (approvalsItem as { children?: { label: string }[] }).children ?? [];
  }

  it("developer sees Source Approval and Impact Approval", () => {
    const labels = getApprovalItems("developer").map((c) => c.label);
    expect(labels).toContain("Source Approval");
    expect(labels).toContain("Impact Approval");
  });

  it("pdm sees Business and Retention Approval and Ranger Policy Approval", () => {
    const labels = getApprovalItems("pdm").map((c) => c.label);
    expect(labels).toContain("Business and Retention Approval");
    expect(labels).toContain("Ranger Policy Approval");
  });
});

describe("getSidebarContent — Identifier children", () => {
  function getIdentifierItems(role: "developer" | "pdm", rrType: "normal" | "minor" | "bug-fix") {
    const { sections } = getSidebarContent("tasks", role, rrType);
    const taskSection = sections.find((s) => s.title === "Task Sections")!;
    const idItem = taskSection.items.find((i) => i.label === "Identifiers")!;
    return (idItem as { children?: { label: string }[] }).children ?? [];
  }

  it("developer + normal RR → 2 identifier items (User Story ID + ARB Number)", () => {
    const items = getIdentifierItems("developer", "normal");
    expect(items).toHaveLength(2);
    expect(items[0].label).toBe("User Story ID");
    expect(items[1].label).toBe("ARB Number");
  });

  it("developer + minor RR → 1 identifier item (secondary hidden)", () => {
    const items = getIdentifierItems("developer", "minor");
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe("User Story ID");
  });

  it("pdm + normal RR → 2 identifier items (Feature ID + Use Case Number)", () => {
    const items = getIdentifierItems("pdm", "normal");
    expect(items).toHaveLength(2);
    expect(items[0].label).toBe("Feature ID");
    expect(items[1].label).toBe("Use Case Number");
  });

  it("pdm + bug-fix RR → 1 identifier item", () => {
    const items = getIdentifierItems("pdm", "bug-fix");
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe("Feature ID");
  });
});

describe("getSidebarContent — unknown/null role", () => {
  it("returns empty sections for null role", () => {
    const content = getSidebarContent("tasks", null);
    expect(content.sections).toHaveLength(0);
  });
});
