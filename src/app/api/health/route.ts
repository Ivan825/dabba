import { count } from "drizzle-orm";
import { db, schema } from "@/db";
import { json } from "@/lib/http";

/**
 * Liveness by default: never touches the database, so an uptime monitor pinging this every
 * minute cannot keep Neon's scale-to-zero compute awake (and burn the free plan's hours).
 * `?deep=1` also checks the database and that the catalogue is seeded.
 */
export async function GET(req: Request) {
  const base = { ok: true, genie: !!process.env.ANTHROPIC_API_KEY, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev" };
  if (new URL(req.url).searchParams.get("deep") !== "1") return json(base);
  const started = Date.now();
  try {
    const [[r], [d]] = await Promise.all([db.select({ n: count() }).from(schema.restaurants), db.select({ n: count() }).from(schema.dishes)]);
    return json({ ...base, ok: r.n === 120 && d.n === 3000, restaurants: r.n, dishes: d.n, db_ms: Date.now() - started, ...dbPlace() });
  } catch {
    return json({ ...base, ok: false, error: "database unreachable" }, { status: 503 });
  }
}

/**
 * Where the function and the database run (cloud regions only, never the host or credentials), so
 * a slow round trip can be traced to distance rather than code.
 */
function dbPlace() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "";
  const db_region = url.match(/\.((?:[a-z]+-)?[a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech/)?.[1] ?? (/localhost|127\.0\.0\.1/.test(url) ? "local" : "unknown");
  return { db_region, function_region: process.env.VERCEL_REGION ?? "local" };
}

