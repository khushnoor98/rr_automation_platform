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
    const msg = (() => { try { return JSON.parse(body).error; } catch { return undefined; } })() ?? body ?? res.statusText;
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}
