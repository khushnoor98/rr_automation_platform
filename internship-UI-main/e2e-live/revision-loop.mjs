// Live check of the send-back / resubmit loop against a running backend (default http://localhost:3001).
// Creates one RR as `developer` (using an existing use case + ARB from the registry), submits it,
// has rr-team send it back with a flagged ETA, has the developer resubmit with an answer, checks what
// the reviewer then sees, approves, and deletes the RR. Usage: node e2e-live/revision-loop.mjs
const BASE = process.env.BASE ?? "http://localhost:3001";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(token ? { "X-RR-Token": token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const login = async (username, password) => (await call("POST", "/auth/login", { username, password })).json.token;

const dev = await login("developer", "dev123");
const team = await login("rr-team", "team123");
const priv = await login("privacy", "priv123");

const arbs = (await call("GET", "/registry/arbs", null, dev)).json;
if (!Array.isArray(arbs) || !arbs.length) { console.log("SKIP  no ARB in the registry to link"); process.exit(0); }
const arb = arbs[0];

const rr = (await call("POST", "/rrs", { title: "revision loop live check (auto-deleted)" }, dev)).json;
const stage = async (id, token, stageId) => (await call("GET", `/rrs/${id}/stages`, null, token)).json.find((s) => s.stage_id === stageId);
try {
  let r = await call("PATCH", `/rrs/${rr.id}`, {
    area_path: "Data\\Check", iteration: "Sprint 1", eta: "2026-11-20", deployment_type: "automated",
    business_vertical: "retail", platform: "backend", rr_type: "normal",
    use_case_number: arb.use_case_number, arb_number: arb.arb_number, use_cases: ["live check"],
    members: { developers: ["developer@rrportal.demo"], leads: ["developer@rrportal.demo"], pdms: ["pdm@rrportal.demo"] },
  }, dev);
  ok(r.status === 200, `form saved (${r.status}${r.json?.error ? " " + r.json.error : ""})`);
  r = await call("POST", `/rrs/${rr.id}/submit`, null, dev);
  ok(r.status === 200 || r.status === 201, `submitted (${r.status}${r.json?.error ? " " + r.json.error : ""})`);

  // nothing to resubmit before any send-back
  r = await call("POST", `/rrs/${rr.id}/resubmit`, { responses: {} }, dev);
  ok(r.status === 400, "resubmit refused while no stage has asked for changes");

  // a reviewer cannot resubmit
  r = await call("POST", `/rrs/${rr.id}/resubmit`, { responses: {} }, team);
  ok(r.status === 403, "reviewer cannot resubmit");

  // rr-team sends it back with a flagged ETA
  r = await call("PATCH", `/rrs/${rr.id}/stages/rr-team`, { status: "revise", flags: { eta: "ETA clashes with the month-end freeze" } }, team);
  ok(r.status === 200, "rr-team requests a revision");
  let st = await stage(rr.id, dev, "rr-team");
  ok(st.status === "revise" && st.flags.eta?.includes("month-end"), "developer sees the revise stage with the flag");

  // developer changes the ETA and answers
  await call("PATCH", `/rrs/${rr.id}`, { eta: "2026-11-05" }, dev);
  r = await call("POST", `/rrs/${rr.id}/resubmit`, { responses: { eta: "Moved to 5 Nov", ignored: "   " } }, dev);
  ok(r.status === 200, "developer resubmits");

  // what rr-team sees now: back in review, the original flag, the developer's answer, the new value
  st = await stage(rr.id, team, "rr-team");
  ok(st.status === "reviewing", "stage is back under review");
  ok(st.flags.eta?.includes("month-end"), "the original flag is still there for the reviewer");
  ok(st.responses.eta === "Moved to 5 Nov", "the developer's answer is there for the reviewer");
  ok(!("ignored" in st.responses), "blank answers are dropped");
  ok(!("__resubmit" in st.flags), "the wrapper key never leaks into flags");
  const full = (await call("GET", `/rrs/${rr.id}`, null, team)).json;
  ok(String(full.eta).startsWith("2026-11-05"), "the field now holds the new value");
  const fromList = (await call("GET", "/rrs", null, team)).json.find((x) => x.id === rr.id);
  ok(fromList?.stages.find((s) => s.stage_id === "rr-team")?.responses?.eta === "Moved to 5 Nov", "the RR list carries the answer too");

  // only the stage that asked for changes moves; the others are untouched
  const privacy = await stage(rr.id, priv, "privacy");
  ok(privacy.status === "pending", "privacy stage untouched");

  // approving clears the flags and opens the next stage
  r = await call("PATCH", `/rrs/${rr.id}/stages/rr-team`, { status: "approved" }, team);
  ok(r.status === 200, "rr-team approves");
  st = await stage(rr.id, dev, "rr-team");
  ok(st.status === "approved" && Object.keys(st.flags).length === 0, "approved stage carries no flags");
  ok((await stage(rr.id, priv, "privacy")).status === "reviewing", "privacy is now under review");
} finally {
  const d = await call("DELETE", `/rrs/${rr.id}`, null, dev);
  console.log(`cleanup: ${d.status}`);
}
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
