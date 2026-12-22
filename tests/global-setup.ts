import { execSync } from "node:child_process";

/** Migrate and seed the test database once before the suite. */
export default function setup() {
  const env = { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/dabba_test" };
  execSync("pnpm -s tsx scripts/migrate.ts && pnpm -s tsx scripts/seed.ts", { stdio: "inherit", env });
}
