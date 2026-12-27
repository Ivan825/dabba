import { createRequire } from "node:module";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pool?: Pool };

function makePool() {
  // DATABASE_URL, or the names Vercel's Postgres integrations (Neon) set.
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? process.env.DATABASE_URL_UNPOOLED;
  if (!url) {
    throw new Error("No database configured: set DATABASE_URL (locally in .env.local; on Vercel, connect a Neon database under Storage).");
  }
  // Local, or a URL that says so (Docker's "db" host: ?sslmode=disable): no TLS.
  const isLocal = /localhost|127\.0\.0\.1|[?&]sslmode=disable\b/.test(url);
  return new Pool({
    connectionString: url,
    max: isLocal ? 10 : 5,
    // Never wait forever for a connection: a request that can't get one fails (and its
    // transaction rolls back) instead of hanging the instance.
    connectionTimeoutMillis: 10_000,
    ssl: isLocal ? undefined : true,
    // Named, so the database can tell (and a failure test can find) dabba's own connections.
    application_name: process.env.DB_APP_NAME ?? "dabba",
  });
}

/**
 * DATABASE_URL=pglite:./.pglite runs on PGlite (Postgres compiled to WebAssembly, in this
 * process): a local run with nothing to install. Production and tests use real Postgres.
 */
const requireHere = createRequire(import.meta.url);
const LITE_URL = process.env.DATABASE_URL?.startsWith("pglite:") ? process.env.DATABASE_URL.slice("pglite:".length) : undefined;
function makeLite(dir: string) {
  const { PGlite } = requireHere("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
  const client = new PGlite(dir || undefined);
  // Just enough of a pg Pool for the rest of the code: ending it, and its event hooks.
  const shim = { end: () => client.close(), on: () => shim, off: () => shim, query: (text: string, params?: unknown[]) => client.query(text, params), options: { max: 1 } };
  return { client, shim: shim as unknown as Pool };
}
const lite = LITE_URL !== undefined ? ((globalThis as { __dabbaLite?: ReturnType<typeof makeLite> }).__dabbaLite ??= makeLite(LITE_URL)) : undefined;

/** One pool per process; reused across hot reloads and serverless invocations. */
export const pool = lite ? lite.shim : (globalForDb.pool ?? makePool());
if (!lite && !globalForDb.pool) {
  // A connection the database drops while it sits idle (a restart, a network blip, Neon scaling to
  // zero) emits an error on the pool. Unhandled, that error ends the whole process; the pool
  // already discards the broken connection and opens a new one on the next query.
  pool.on("error", (e) => console.error("database connection dropped while idle:", e.message));
  // The same while a connection is checked out between two queries of a transaction: the
  // transaction's next query fails and it rolls back, but the error event itself must not end the
  // process (found by evals/chaos.ts, which drops connections mid-order).
  pool.on("connect", (client) => client.on("error", (e) => console.error("database connection dropped mid-use:", e.message)));
}
if (!lite) globalForDb.pool = pool;

/**
 * PGlite has one connection. A query through `db` made while a transaction holds it (a guardrail log, a
 * token write, an audit row) would wait for that transaction, which is waiting for the query: the whole
 * process hangs. So in lite mode, while a transaction runs, every `db` call made inside it goes into that
 * transaction (AsyncLocalStorage tracks which one), and a nested `db.transaction` joins it. Transactions
 * keep their meaning: all-or-nothing writes, row locks and advisory locks.
 */
const { AsyncLocalStorage: ALS } = requireHere("node:async_hooks") as typeof import("node:async_hooks");
const liteTx = new ALS<{ tx: unknown; after: (() => Promise<unknown>)[] }>();

/** True inside a lite-mode (PGlite) transaction, where `db` calls join that transaction. */
export const inLiteTransaction = () => liteTx.getStore() !== undefined;

/**
 * A write that must stand even if the surrounding transaction rolls back (the log of a refusal). On
 * Postgres `db` is its own pooled connection, so it runs now. On PGlite, inside a transaction, it runs
 * as soon as the transaction ends, commit or rollback.
 */
export async function outsideTransaction(job: () => Promise<unknown>): Promise<void> {
  const store = liteTx.getStore();
  if (store) store.after.push(job);
  else await job();
}

function liteDb() {
  const real = (requireHere("drizzle-orm/pglite") as typeof import("drizzle-orm/pglite")).drizzle(lite!.client, { schema }) as unknown as ReturnType<typeof drizzle<typeof schema>>;
  const realTransaction = real.transaction.bind(real);
  return new Proxy(real, {
    get(target, prop) {
      const store = liteTx.getStore();
      const tx = store?.tx as object | undefined;
      if (prop === "transaction") {
        return async (fn: (t: unknown) => Promise<unknown>, config?: unknown) => {
          if (store) return fn(tx);
          const after: (() => Promise<unknown>)[] = [];
          try {
            return await realTransaction(((t: unknown) => liteTx.run({ tx: t, after }, () => fn(t))) as never, config as never);
          } finally {
            // Writes that must outlive a rollback (a guardrail stop's log): now that the connection is free.
            for (const job of after) await job().catch((e) => console.error("after-transaction write failed", e));
          }
        };
      }
      const source = (tx ?? target) as Record<PropertyKey, unknown>;
      const value = Reflect.get(source, prop);
      return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(source) : value;
    },
  });
}

export const db = lite ? liteDb() : drizzle(pool, { schema });
export type Db = typeof db;

/** A connection the database dropped or ended: never hand it back to the pool. */
const brokenConnection = (e: unknown) =>
  e instanceof Error && (/ECONNRESET|EPIPE|Connection terminated|terminating connection|Client was closed|Client has encountered a connection error/i.test(e.message) || ["57P01", "57P02", "57P03", "08006", "08003", "08000"].includes((e as { code?: string }).code ?? ""));

/**
 * Every transaction returns its connection to the pool, whatever happens. drizzle sends BEGIN before
 * its own try/finally, so a connection that dies at BEGIN was never released, and enough of those
 * starve the pool (found by evals/chaos.ts). Here the connection is taken and released by us; a
 * broken one is destroyed instead of reused.
 */
const safeTransaction: Db["transaction"] = async (fn, config) => {
  const client = await pool.connect();
  let failure: unknown;
  try {
    return await drizzle(client, { schema }).transaction(fn as never, config);
  } catch (e) {
    failure = e;
    throw e;
  } finally {
    client.release(brokenConnection(failure) ? (failure as Error) : undefined);
  }
};
if (!lite) (db as { transaction: Db["transaction"] }).transaction = safeTransaction;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };
