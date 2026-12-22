import { count } from "drizzle-orm";
import { db, schema } from "@/db";
import { json } from "@/lib/http";

/** Liveness and readiness: database reachable and catalogue seeded. */
export async function GET() {
  const started = Date.now();
  try {
    const [[r], [d]] = await Promise.all([db.select({ n: count() }).from(schema.restaurants), db.select({ n: count() }).from(schema.dishes)]);
    return json({ ok: r.n === 120 && d.n === 3000, restaurants: r.n, dishes: d.n, genie: !!process.env.ANTHROPIC_API_KEY, db_ms: Date.now() - started, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev" });
  } catch {
    return json({ ok: false, error: "database unreachable" }, { status: 503 });
  }
}
