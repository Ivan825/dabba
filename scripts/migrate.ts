/** Apply SQL migrations from ./drizzle. Runs before every production build. */
// Schema changes go over Neon's direct connection when available, not the pooler.
if (process.env.POSTGRES_URL_NON_POOLING) process.env.DATABASE_URL = process.env.POSTGRES_URL_NON_POOLING;

const { migrate } = await import("drizzle-orm/node-postgres/migrator");
const { db, pool } = await import("../src/db");

try {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations applied.");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await pool.end();
}
export {};
