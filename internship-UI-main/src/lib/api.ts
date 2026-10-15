// Empty string = same origin (Databricks Apps prod + Vite proxy in local dev)
const BASE = import.meta.env.VITE_API_URL ?? "";

export async function apiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const token = localStorage.getItem("rr_token");
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      // ponytail: X-RR-Token instead of Authorization — Databricks Apps proxy strips Authorization
      ...(token ? { "X-RR-Token": token } : {}),
      ...(opts?.headers ?? {}),
    },
  });
  if (!res.ok) {
    // Expired/invalid session: drop to the login screen instead of erroring forever
    // (e.g. the 5s chat poll would otherwise re-throw indefinitely).
    if (res.status === 401 && token && path !== "/auth/login") {
      localStorage.removeItem("rr_token");
      location.reload();
    }
    const body = await res.text().catch(() => "");
    const parsed = (() => { try { return JSON.parse(body); } catch { return undefined; } })();
    const err = new Error(parsed?.error ?? body ?? res.statusText);
    // Structured error payloads (e.g. the release-form gate's { error, missing }) ride along
    // here so callers can show specifics instead of just the summary message.
    if (parsed) (err as Error & { details?: unknown }).details = parsed;
    throw err;
  }
  return res.json() as Promise<T>;
}
