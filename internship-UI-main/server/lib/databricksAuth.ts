// Mints app-to-app OAuth tokens for calling rr-agent's Databricks App server-to-server.
// Databricks Apps auto-injects DATABRICKS_CLIENT_ID/DATABRICKS_CLIENT_SECRET/DATABRICKS_HOST
// for this app's own service principal — nothing to provision beyond granting that
// service principal CAN_USE on the rr-agent app. When running outside a Databricks App
// (e.g. the Vercel deployment, which gets no auto-injected service-principal creds), fall
// back to the DATABRICKS_TOKEN PAT already configured there — Databricks Apps' front door
// accepts any workspace-valid bearer token from a principal with CAN_USE, not just M2M OAuth.

let cached: { token: string; expiresAt: number } | null = null;

export async function getAppServiceToken(): Promise<string | null> {
  const host = process.env.DATABRICKS_HOST;
  const clientId = process.env.DATABRICKS_CLIENT_ID;
  const clientSecret = process.env.DATABRICKS_CLIENT_SECRET;
  if (!host || !clientId || !clientSecret) return process.env.DATABRICKS_TOKEN ?? null;

  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;

  // Databricks Apps' auto-injected DATABRICKS_HOST is a bare hostname, no scheme.
  const base = /^https?:\/\//.test(host) ? host : `https://${host}`;
  const res = await fetch(`${base.replace(/\/$/, "")}/oidc/v1/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "all-apis" }),
  });
  if (!res.ok) {
    throw new Error(`Databricks OAuth token request failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return cached.token;
}

// rr-agent (Databricks Apps) auto-stops when idle. Fire this on login so it's warming up by
// the time the user opens the agent chat — best-effort, never throws (login must not fail on it).
export async function wakeAgentApp(): Promise<void> {
  const host = process.env.DATABRICKS_HOST;
  if (!host) return; // local dev / non-Databricks deploys: no app to wake

  try {
    const token = await getAppServiceToken();
    if (!token) return;
    const base = /^https?:\/\//.test(host) ? host : `https://${host}`;
    const res = await fetch(`${base.replace(/\/$/, "")}/api/2.0/apps/rr-agent/start`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error(`wakeAgentApp: start request failed (${res.status}): ${await res.text()}`);
  } catch (err) {
    console.error("wakeAgentApp failed:", err);
  }
}
