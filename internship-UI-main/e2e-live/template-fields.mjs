// Live check of the template-aligned RR Document fields against a running backend (default http://localhost:3001).
// Creates one draft RR as `developer`, saves the new keys, checks old keys survive a save, then deletes it.
// Usage: node e2e-live/template-fields.mjs
const BASE = process.env.BASE ?? "http://localhost:3001";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(token ? { "X-RR-Token": token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};

const { json: login } = await call("POST", "/auth/login", { username: "developer", password: "dev123" });
const t = login.token;
const rr = (await call("POST", "/rrs", { title: "template fields live check (auto-deleted)" }, t)).json;
try {
  // an RR that already holds values under the OLD keys (what existing RRs look like)
  const oldScripts = JSON.stringify([{ "Script Name": "load.py", Type: "py", Status: "ok", Approver: "lead" }]);
  const oldStats = JSON.stringify([{ "Test Case ID": "T1", Description: "d", "Expected Result": "e", "Actual Result": "a", Status: "pass", "Executed By": "me" }]);
  let r = await call("PATCH", `/rrs/${rr.id}`, { form_data: { "intro-scripts": oldScripts, "test-stats": oldStats, "dlv-recon": "keep me", "exec-ranger": "keep me too" } }, t);
  ok(r.status === 200, "old-key values saved");

  // save the new keys (a later save that does not mention the old keys)
  const newFields = {
    "intro-cluster-ingestion": "Medium", "intro-cluster-kpi": "Serverless", "intro-job-name": "daily_load", "intro-pipeline-name": "p1",
    "intro-files": JSON.stringify([{ "File Name": "a.py", Description: "d", Size: "1KB", Attachment: "", "CI/CD Path": "/x" }]),
    "tbl-pii-tag": "Yes", "tbl-pii-verified-by": "Asha", "arb-cluster-type": "Serverless",
    "impact-is-jdap": "Yes", "impact-jdap-team": "Ops", "sys-impact-outside": "none", "sys-impact-iso": "IVR", "sys-downtime": "02:00-03:00",
    "test-dev-stats": JSON.stringify([{ "Table Name": "t", "Avg data size per day": "1GB", "Avg record count per day": "10", "Avg files per day": "2", "Avg size per file": "500MB" }]),
    "tbl-retention-gt1y": "No",
  };
  r = await call("PATCH", `/rrs/${rr.id}`, { form_data: newFields }, t);
  ok(r.status === 200, "new-key values saved");
  const g = (await call("GET", `/rrs/${rr.id}`, null, t)).json;
  for (const [k, v] of Object.entries(newFields)) ok(g.form_data[k] === v, `round trip: ${k}`);
  ok(g.form_data["intro-scripts"] === oldScripts, "old intro-scripts value untouched");
  ok(g.form_data["test-stats"] === oldStats, "old test-stats value untouched");
  ok(g.form_data["dlv-recon"] === "keep me" && g.form_data["exec-ranger"] === "keep me too", "hidden fields keep their stored values");

  // the document-context route now carries the ARB extras (null here: no ARB linked to this RR)
  const ctx = await call("GET", `/rrs/${rr.id}/document-context`, null, t);
  ok(ctx.status === 200 && ctx.json && "arb" in ctx.json, "document-context answers");

  // link a real ARB if one exists and check attendees / host / dev_lead are present
  const arbs = (await call("GET", "/registry/arbs", null, t)).json;
  const withArb = Array.isArray(arbs) ? arbs[0] : null;
  if (withArb) {
    await call("PATCH", `/rrs/${rr.id}`, { use_case_number: withArb.use_case_number, arb_number: withArb.arb_number }, t);
    const c2 = (await call("GET", `/rrs/${rr.id}/document-context`, null, t)).json;
    ok(c2.arb?.arb_number === withArb.arb_number, "ARB linked and returned");
    ok(Array.isArray(c2.arb?.attendees) && "host" in c2.arb && "dev_lead" in c2.arb, "ARB carries attendees, host and dev_lead");
    ok(c2.use_case?.use_case_number === withArb.use_case_number, "linked use case returned");
  } else console.log("SKIP  no ARB in the registry to link");
} finally {
  await call("DELETE", `/rrs/${rr.id}`, null, t);
}
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
