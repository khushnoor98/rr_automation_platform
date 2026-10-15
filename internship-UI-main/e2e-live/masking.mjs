// Live check of server-side PII masking against a running backend (default http://localhost:3001).
// Creates one draft RR as `developer`, exercises PATCH, then deletes it. Usage: node e2e-live/masking.mjs
const BASE = process.env.BASE ?? "http://localhost:3001";
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };
const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(token ? { "X-RR-Token": token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const sample = (rows) => JSON.stringify(rows.map((r) => ({ "Table Name": "cust", "Column Name": "", "Sample Value 1": "", "Sample Value 2": "", "Sample Value 3": "", ...r })));
const cell = (fd, key, i = 0, k = "Sample Value 1") => JSON.parse(fd[key])[i][k];

const { json: login } = await call("POST", "/auth/login", { username: "developer", password: "dev123" });
const t = login.token;
const rr = (await call("POST", "/rrs", { title: "masking live check (auto-deleted)" }, t)).json;
try {
  // 1 raw email in a PII column → masked in the response AND in storage
  let r = await call("PATCH", `/rrs/${rr.id}`, { form_data: { "infosec-sample": sample([
    { "Column Name": "customer_email", "Sample Value 1": "a.person@example.com", "Sample Value 2": "Alice" },
    { "Column Name": "amount", "Sample Value 1": "42" },
  ]) } }, t);
  ok(r.status === 200, "PATCH ok");
  ok(cell(r.json.form_data, "infosec-sample") === "a***@example.com", "email masked in response");
  ok(cell(r.json.form_data, "infosec-sample", 0, "Sample Value 2") === "A****", "name-column value masked generically");
  ok(cell(r.json.form_data, "infosec-sample", 1) === "42", "non-PII column untouched");
  ok(r.json.masking_report?.reduce((n, e) => n + e.count, 0) === 2, "report counts 2 masked values");
  let g = (await call("GET", `/rrs/${rr.id}`, null, t)).json;
  ok(cell(g.form_data, "infosec-sample") === "a***@example.com", "stored value is masked (fresh GET)");
  ok(JSON.parse(g.form_data["masking-report"]).total === 2, "masking-report stored for Privacy");
  ok(!JSON.stringify(g.form_data).includes("a.person@example.com"), "original appears nowhere in the stored document");

  // 2 re-save is a no-op
  r = await call("PATCH", `/rrs/${rr.id}`, { form_data: { "infosec-sample": g.form_data["infosec-sample"] } }, t);
  ok(r.json.masking_report.length === 0 && cell(r.json.form_data, "infosec-sample") === "a***@example.com", "re-save masks nothing more");

  // 3 dictionary-only save doesn't unmask
  r = await call("PATCH", `/rrs/${rr.id}`, { form_data: { "infosec-dict": JSON.stringify([{ Column: "x", "Data Type": "string", Nullable: "no", Description: "", "PII Flag": "No" }]) } }, t);
  ok(cell(r.json.form_data, "infosec-sample") === "a***@example.com", "dictionary-only save leaves masked samples masked");

  // 4 stored dictionary classifies a sample-only save
  await call("PATCH", `/rrs/${rr.id}`, { form_data: { "infosec-dict": JSON.stringify([{ Column: "nickname", "Data Type": "string", Nullable: "no", Description: "", "PII Flag": "Yes" }]) } }, t);
  r = await call("PATCH", `/rrs/${rr.id}`, { form_data: { "tbl-sample-data": sample([{ "Column Name": "nickname", "Sample Value 1": "Bobby" }]) } }, t);
  ok(cell(r.json.form_data, "tbl-sample-data") === "B****", "stored dictionary flag applied to a sample-only save");

  // 5 override: PII Flag No + reason un-flags a name-only match
  r = await call("PATCH", `/rrs/${rr.id}`, { form_data: {
    "infosec-dict": JSON.stringify([{ Column: "first_name", "Data Type": "string", Nullable: "no", Description: "Not PII: product first name", "PII Flag": "No" }]),
    "minor-sample": sample([{ "Column Name": "first_name", "Sample Value 1": "Widget" }]) } }, t);
  ok(cell(r.json.form_data, "minor-sample") === "Widget", "documented override leaves a name-only match unmasked");

  // 6 malformed JSON stored as-is and reported
  r = await call("PATCH", `/rrs/${rr.id}`, { form_data: { "bug-sample": "{oops" } }, t);
  ok(r.json.form_data["bug-sample"] === "{oops" && r.json.masking_report[0]?.kind === "unparsed", "malformed JSON stored as-is and reported");

  // 7 clients may not write the report
  r = await call("PATCH", `/rrs/${rr.id}`, { form_data: { "masking-report": "{}" } }, t);
  ok(r.status === 400, "client write of masking-report rejected");
} finally {
  const d = await call("DELETE", `/rrs/${rr.id}`, null, t);
  console.log("cleanup:", d.status);
}
process.exit(fails ? 1 : 0);
