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
  });
}

/** One pool per process; reused across hot reloads and serverless invocations. */
export const pool = globalForDb.pool ?? makePool();
globalForDb.pool = pool;

export const db = drizzle(pool, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };
