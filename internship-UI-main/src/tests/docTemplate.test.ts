import { describe, it, expect } from "vitest";
import { SECTION_META, getSectionValidationFields } from "../app/components/pages/RRDocumentPage";
import { evaluateFields } from "../app/components/shared/validation";
import { RETENTION_APPROVAL_DAYS, RETENTION_QUESTION } from "../app/components/shared/docConfig";

const allKeys = () => Object.keys(SECTION_META).flatMap((s) => getSectionValidationFields(s).map((f) => f.key));
const field = (section: string, key: string, fd: Record<string, string> = {}, attached: string[] = []) =>
  getSectionValidationFields(section, fd, attached).find((f) => f.key === key)!;
const status = (section: string, key: string, fd: Record<string, string> = {}, attached: string[] = []) =>
  evaluateFields([field(section, key, fd, attached)])[0].status;

describe("tab order", () => {
  it("has Impact after Delivery Checklist and Infosec before Test Results", () => {
    const order = Object.keys(SECTION_META);
    expect(order.indexOf("impact")).toBe(order.indexOf("delivery-checklist") + 1);
    expect(order.indexOf("infosec")).toBeLessThan(order.indexOf("test-results"));
    expect(order[order.length - 1]).toBe("test-results");
  });
});

describe("hidden and replaced fields", () => {
  it("no longer lists the hidden fields", () => {
    for (const k of ["dlv-recon", "exec-ranger", "test-screenshot-tuning", "test-screenshot-airflow"]) expect(allKeys()).not.toContain(k);
  });
  it("uses new keys where table columns changed, never the old ones", () => {
    expect(allKeys()).toContain("intro-files");
    expect(allKeys()).toContain("test-dev-stats");
    expect(allKeys()).not.toContain("intro-scripts");
    expect(allKeys()).not.toContain("test-stats");
  });
});

describe("required and conditional rules", () => {
  it("requires cluster size, job name, PII tag, impact mail and JDAP answer", () => {
    expect(status("introduction", "intro-cluster-ingestion")).toBe("warning");
    expect(status("introduction", "intro-job-name")).toBe("warning");
    expect(status("table-information", "tbl-pii-tag")).toBe("warning");
    expect(status("impact", "impact-mail")).toBe("warning");
    expect(status("impact", "impact-is-jdap")).toBe("warning");
    expect(status("introduction", "intro-job-name", { "intro-job-name": "daily_load" })).toBe("pass");
  });
  it("leaves pipeline name, KPI compute and downtime optional", () => {
    for (const [s, k] of [["introduction", "intro-pipeline-name"], ["introduction", "intro-cluster-kpi"], ["impact", "sys-downtime"]]) expect(status(s, k)).toBe("skipped");
  });
  it("needs verified-by only when the PII tag is Yes", () => {
    expect(status("table-information", "tbl-pii-verified-by", { "tbl-pii-tag": "No" })).toBe("skipped");
    expect(status("table-information", "tbl-pii-verified-by", { "tbl-pii-tag": "Yes" })).toBe("warning");
    expect(status("table-information", "tbl-pii-verified-by", { "tbl-pii-tag": "Yes", "tbl-pii-verified-by": "Asha" })).toBe("pass");
  });
  it("needs the JDAP team and SOP only when the change is JDAP", () => {
    expect(status("impact", "impact-jdap-team", { "impact-is-jdap": "No" })).toBe("skipped");
    expect(status("impact", "impact-jdap-team", { "impact-is-jdap": "Yes" })).toBe("warning");
    expect(status("impact", "impact-jdap-sop", { "impact-is-jdap": "No" })).toBe("skipped");
    expect(status("impact", "impact-jdap-sop", { "impact-is-jdap": "Yes" })).toBe("warning");
    expect(status("impact", "impact-jdap-sop", { "impact-is-jdap": "Yes" }, ["impact-jdap-sop"])).toBe("pass");
  });
  it("needs the retention mail only when retention exceeds the threshold", () => {
    expect(status("table-information", "retention-approval", { "tbl-retention-gt1y": "No" })).toBe("skipped");
    expect(status("table-information", "retention-approval", { "tbl-retention-gt1y": "Yes" })).toBe("warning");
  });
});

describe("ARB fields", () => {
  it("types only cluster type and approval mail; the rest comes from the registry", () => {
    const keys = getSectionValidationFields("table-information").map((f) => f.key);
    expect(keys).toEqual(expect.arrayContaining(["arb-registry", "arb-cluster-type", "arb-mail"]));
    expect(keys).not.toContain("arb-attendees");
    expect(keys).not.toContain("arb-approved-by");
    expect(status("table-information", "arb-cluster-type")).toBe("warning");
    expect(status("table-information", "arb-mail")).toBe("warning");
  });
});

describe("retention threshold", () => {
  it("is one constant that drives the wording", () => {
    expect(RETENTION_APPROVAL_DAYS).toBe(7);
    expect(RETENTION_QUESTION).toContain(String(RETENTION_APPROVAL_DAYS));
  });
});
