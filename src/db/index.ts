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
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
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

/** One pool per process; reused across hot reloads and serverless invocations. */
export const pool = globalForDb.pool ?? makePool();
if (!globalForDb.pool) {
  // A connection the database drops while it sits idle (a restart, a network blip, Neon scaling to
  // zero) emits an error on the pool. Unhandled, that error ends the whole process; the pool
  // already discards the broken connection and opens a new one on the next query.
  pool.on("error", (e) => console.error("database connection dropped while idle:", e.message));
  // The same while a connection is checked out between two queries of a transaction: the
  // transaction's next query fails and it rolls back, but the error event itself must not end the
  // process (found by evals/chaos.ts, which drops connections mid-order).
  pool.on("connect", (client) => client.on("error", (e) => console.error("database connection dropped mid-use:", e.message)));
}
globalForDb.pool = pool;

export const db = drizzle(pool, { schema });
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
(db as { transaction: Db["transaction"] }).transaction = safeTransaction;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };
