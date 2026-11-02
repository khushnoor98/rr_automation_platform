import pg from "pg";
import { AsyncLocalStorage } from "node:async_hooks";

const { Pool, types } = pg;

// pg's default DATE (oid 1082) parser returns a JS Date at local midnight, which
// JSON.stringify then renders as a full UTC timestamp — shifted a calendar day in any
// timezone ahead of UTC, and not a shape `<input type="date">` accepts at all (it wants a
// bare "YYYY-MM-DD"). rrs.eta and tops_deployment_info's two date columns are DATE, not
// TIMESTAMP, precisely because they're calendar dates with no time component — so return
// the raw "YYYY-MM-DD" string pg already parsed off the wire instead of re-boxing it as a
// Date. Registered once, process-wide, before any query runs.
types.setTypeParser(1082, (val: string) => val);

// The one connection pool for the process — created here (not in client.ts) so this module
// has no dependency on client.ts or middleware/auth.ts, avoiding a circular import between
// the two (client.ts already imports from auth.ts for setStageRolePermissions).
export const pool = new Pool({
  host: process.env.LAKEBASE_HOST,
  port: Number(process.env.LAKEBASE_PORT ?? 5432),
  database: process.env.LAKEBASE_DATABASE,
  user: process.env.LAKEBASE_USER,
  password: process.env.LAKEBASE_PASSWORD,
  ssl: { rejectUnauthorized: false },   // Lakebase requires sslmode=require
  options: "-c search_path=rr_portal",  // every table lives in rr_portal, not public
  // The default drops an idle connection after 10 s, so any quiet gap made the next request pay a
  // fresh TCP + TLS + auth handshake (about 1.3 s against a remote Lakebase). Keep them warm longer.
  idleTimeoutMillis: 5 * 60_000,
  keepAlive: true,
});

// pg.Pool emits 'error' on any idle client the server drops (e.g. Lakebase closing a
// connection after a period of inactivity) — without a handler, that's an unhandled
// 'error' event, which crashes the entire process, not just that one connection.
pool.on("error", (err) => {
  console.error("Postgres pool idle-client error (non-fatal, pool recovers):", err.message);
});

const SAFE_UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SAFE_ROLE = /^[A-Za-z0-9_-]{1,40}$/;

interface RequestContext {
  userId: string | null;
  role: string | null;
  client: pg.PoolClient | null;
  connecting: Promise<pg.PoolClient> | null;
  // FIFO queue every query on this request's connection rides — see scopedQuery below for
  // why this can't just be "call client.query() whenever".
  chain: Promise<void>;
}

const als = new AsyncLocalStorage<RequestContext>();

// Runs `fn` (the rest of the request) with a per-request context available to every
// query() call made anywhere in the call stack, however deeply nested — no need to thread
// a client/user argument through every route handler and helper. The underlying Postgres
// connection is only checked out lazily, on the first query() call that actually happens
// inside `fn` (see scopedQuery) — a request that 401s before touching the DB never pays
// for a checkout. Everything the request writes lands in one transaction: committed if
// `fn` resolves, rolled back if it throws.
export async function runWithRequestContext<T>(
  user: { userId: string; role: string } | null,
  fn: () => Promise<T>
): Promise<T> {
  const ctx: RequestContext = {
    userId: user?.userId ?? null, role: user?.role ?? null,
    client: null, connecting: null, chain: Promise.resolve(),
  };
  try {
    const result = await als.run(ctx, fn);
    if (ctx.client) await enqueue(ctx, () => ctx.client!.query("COMMIT"));
    return result;
  } catch (err) {
    if (ctx.client) await enqueue(ctx, () => ctx.client!.query("ROLLBACK")).catch(() => {});
    throw err;
  } finally {
    ctx.client?.release();
  }
}

async function ensureClient(ctx: RequestContext): Promise<pg.PoolClient> {
  if (ctx.client) return ctx.client;
  if (!ctx.connecting) {
    ctx.connecting = (async () => {
      const client = await pool.connect();
      try {
        if (SAFE_UUID.test(ctx.userId ?? "") && SAFE_ROLE.test(ctx.role ?? "")) {
          // One round trip instead of three (BEGIN + two set_config), which was most of the fixed cost of
          // every request against a remote Lakebase. Both values were just checked against strict
          // patterns, so putting them in the statement as literals cannot inject anything.
          await client.query(
            `BEGIN; SELECT set_config('app.current_user_id', '${ctx.userId}', true); SELECT set_config('app.current_role', '${ctx.role}', true)`
          );
        } else {
          // Anything unexpected takes the parameterized path, exactly as before.
          await client.query("BEGIN");
          await client.query("SELECT set_config('app.current_user_id', $1, true)", [ctx.userId]);
          await client.query("SELECT set_config('app.current_role', $1, true)", [ctx.role]);
        }
      } catch (err) {
        client.release();
        throw err;
      }
      ctx.client = client;
      return client;
    })();
  }
  return ctx.connecting;
}

// Chains `task` onto the request's queue so it only starts once every earlier-queued task
// has settled (success or failure) — never lets one rejection wedge the queue.
function enqueue<T>(ctx: RequestContext, task: () => Promise<T>): Promise<T> {
  const run = ctx.chain.then(task, task);
  ctx.chain = run.then(() => undefined, () => undefined);
  return run;
}

// Runs one query on the current request's scoped, transaction-bound connection, queued
// behind any earlier queries from the same request. Route handlers routinely fire several
// query() calls concurrently (e.g. `Promise.all(rows.map(enrichRR))` in rrs.ts) — that's
// fine against the pool, where each call can check out its own connection, but everything
// in a request now shares ONE connection (so RLS sees one consistent identity per
// transaction), and node-postgres's Client doesn't support overlapping queries on a single
// connection issued without awaiting between them — it warns today and drops support in a
// future major version. Queueing here keeps request code correct without callers ever
// knowing their queries got serialized. Returns null outside of runWithRequestContext
// (startup/seed code, tests) so callers fall back to the plain pool.
export async function scopedQuery(sql: string, params: unknown[]): Promise<pg.QueryResult | null> {
  const ctx = als.getStore();
  if (!ctx) return null;
  const client = await ensureClient(ctx);
  return enqueue(ctx, () => client.query(sql, params));
}
