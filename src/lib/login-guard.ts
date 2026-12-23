import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { sha256 } from "@/lib/ids";

/**
 * Wrong passwords counted per email, in Postgres, so the limit holds across every server instance
 * (the per-address limit in auth.ts lives in one instance's memory). Five wrong in 15 minutes lock
 * that email for 15 minutes. Unknown emails are counted the same way, so the answer never says
 * whether an account exists. The public demo accounts are exempt: their password is printed in the
 * README, so locking them would only let anyone lock judges out.
 */
export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60_000;
const exempt = (email: string) => email.endsWith("@twiggy.test");
const key = (email: string) => sha256(email.trim().toLowerCase());

/** Minutes until this email may try again, or 0. */
export async function lockedFor(email: string, now = new Date()): Promise<number> {
  if (exempt(email)) return 0;
  const [r] = await db.select().from(schema.loginFailures).where(eq(schema.loginFailures.emailHash, key(email)));
  return r?.lockedUntil && r.lockedUntil > now ? Math.ceil((r.lockedUntil.getTime() - now.getTime()) / 60_000) : 0;
}

export async function recordFailure(email: string, now = new Date()) {
  if (exempt(email)) return;
  const k = key(email);
  const [r] = await db.select().from(schema.loginFailures).where(eq(schema.loginFailures.emailHash, k));
  const fresh = !r || now.getTime() - r.firstAt.getTime() > WINDOW_MS;
  const failures = fresh ? 1 : r.failures + 1;
  const lockedUntil = failures >= MAX_FAILURES ? new Date(now.getTime() + WINDOW_MS) : null;
  await db
    .insert(schema.loginFailures)
    .values({ emailHash: k, failures, firstAt: fresh ? now : r.firstAt, lockedUntil })
    .onConflictDoUpdate({ target: schema.loginFailures.emailHash, set: { failures, firstAt: fresh ? now : r!.firstAt, lockedUntil } });
}

export async function clearFailures(email: string) {
  await db.delete(schema.loginFailures).where(eq(schema.loginFailures.emailHash, key(email)));
}
