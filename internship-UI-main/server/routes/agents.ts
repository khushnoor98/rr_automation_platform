// Proxies /agents/* to the rr-agent Databricks App server-to-server, so the browser
// never talks to rr-agent's origin directly (that origin sits behind its own Databricks
// OIDC login, which a background fetch() can't complete).
import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.ts";
import { getAppServiceToken } from "../lib/databricksAuth.ts";

const AGENT_APP_URL = (process.env.AGENT_APP_URL ?? "http://localhost:8000").replace(/\/$/, "");

const agentsRoutes = new Hono();

agentsRoutes.all("/*", requireAuth, async (c) => {
  const headers = new Headers();
  const contentType = c.req.header("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);

  // rr-agent verifies this itself (user identity, thread ownership, rate limiting) —
  // forward it as-is regardless of which header the caller used to reach us.
  const rrToken = c.req.header("X-RR-Token") ?? c.req.header("Authorization")?.replace(/^Bearer /, "");
  if (rrToken) headers.set("X-RR-Token", rrToken);

  const serviceToken = await getAppServiceToken();
  if (serviceToken) headers.set("Authorization", `Bearer ${serviceToken}`);

  let res: Response;
  try {
    // Bounds time-to-first-byte only — fetch() resolves once headers arrive,
    // well before rr-agent's SSE body finishes streaming. The JSON endpoints
    // (/chat, /validate) buffer a full LLM call before responding, which can
    // take 30s+ on the Databricks endpoint, so the bound is generous.
    res = await fetch(`${AGENT_APP_URL}${c.req.path}`, {
      method: c.req.method,
      headers,
      body: ["GET", "HEAD"].includes(c.req.method) ? undefined : await c.req.arrayBuffer(),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return c.json(
      { error: timedOut ? "rr-agent did not respond within 60s" : `rr-agent request failed: ${(err as Error).message}` },
      timedOut ? 504 : 502
    );
  }

  // Strip encoding/length headers so undici recomputes them for the proxied body
  // (SSE bodies are chunked anyway, but a stale content-length can hang a proxy).
  const outHeaders = new Headers(res.headers);
  outHeaders.delete("content-encoding");
  outHeaders.delete("content-length");
  return new Response(res.body, { status: res.status, headers: outHeaders });
});

export default agentsRoutes;
