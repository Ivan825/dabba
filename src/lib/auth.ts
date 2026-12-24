import bcrypt from "bcryptjs";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { loadActor, type Actor } from "@/lib/commerce/users";
import { newSecret, sha256 } from "@/lib/ids";

export const SESSION_COOKIE = "twiggy_session";
const SESSION_DAYS = 30;

// ─── Passwords ───────────────────────────────────────────────────────────────

export const hashPassword = (password: string) => bcrypt.hash(password, 10);

let dummyHash: string | undefined;

export async function verifyPassword(password: string, hash: string | null) {
  // Compare against a dummy hash when there is none, so timing does not reveal which emails exist.
  dummyHash ??= await bcrypt.hash("no-such-user", 10);
  const ok = await bcrypt.compare(password, hash ?? dummyHash);
  return ok && hash != null;
}

// ─── Browser sessions ────────────────────────────────────────────────────────

export async function createSession(userId: string) {
  const token = newSecret("sess");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(schema.sessions).values({ tokenHash: sha256(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
  jar.delete(SESSION_COOKIE);
}

/** The signed-in person for a page or route handler, or null. */
export async function currentActor(): Promise<Actor | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [s] = await db
    .select({ userId: schema.sessions.userId })
    .from(schema.sessions)
    .where(and(eq(schema.sessions.tokenHash, sha256(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return s ? loadActor(s.userId) : null;
}

// ─── MCP bearer tokens ───────────────────────────────────────────────────────

/** Create a bearer token for the MCP server. The plain token is returned once and never stored. */
export async function createApiToken(userId: string, label: string) {
  const token = newSecret("twg");
  const [row] = await db
    .insert(schema.apiTokens)
    .values({ userId, tokenHash: sha256(token), prefix: token.slice(0, 10), label: label.slice(0, 60) })
    .returning({ id: schema.apiTokens.id });
  return { token, id: row.id };
}

/** Resolve an `Authorization: Bearer …` header to a person. */
export async function actorFromBearer(header: string | null): Promise<Actor | null> {
  const m = header?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const hash = sha256(m[1]);
  const [t] = await db
    .select({ id: schema.apiTokens.id, userId: schema.apiTokens.userId, lastUsedAt: schema.apiTokens.lastUsedAt, label: schema.apiTokens.label, limits: schema.apiTokens.limits, clientCaps: schema.apiTokens.clientCaps })
    .from(schema.apiTokens)
    .where(and(eq(schema.apiTokens.tokenHash, hash), isNull(schema.apiTokens.revokedAt)))
    .limit(1);
  if (!t) return null;
  // Touch last-used at most once a minute to keep writes off the hot path.
  if (!t.lastUsedAt || Date.now() - t.lastUsedAt.getTime() > 60_000) {
    await db.update(schema.apiTokens).set({ lastUsedAt: new Date() }).where(eq(schema.apiTokens.id, t.id));
  }
  const actor = await loadActor(t.userId);
  return actor ? { ...actor, delegation: { tokenId: t.id, label: t.label, limits: t.limits ?? {}, clientCaps: t.clientCaps ?? undefined } } : null;
}

// ─── Rate limiting ───────────────────────────────────────────────────────────

const buckets = new Map<string, number[]>();

/**
 * A sliding-window limit kept in memory. On serverless each instance has its own window,
 * so this is a speed bump against scripts, not a hard quota (see ARCHITECTURE.md).
 */
/** For tests: forget this instance's own counts, as a fresh instance would. */
export const resetLocalRateLimits = () => buckets.clear();

/** This instance's own count: a fast first gate that needs no database. */
function localLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 10_000) buckets.clear();
  return true;
}

/**
 * Rate limit shared by every server instance: counted in Postgres in fixed windows, so serverless
 * instances (and cold starts) can't each grant the full allowance. This instance's own count runs
 * first as a cheap gate. If the database can't be reached, the request is allowed (logged): a
 * limiter must never take the site down.
 */
export async function rateLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  if (!localLimit(key, max, windowMs)) return false;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  try {
    const [row] = await db
      .insert(schema.rateLimits)
      .values({ key, windowStart, count: 1 })
      .onConflictDoUpdate({ target: [schema.rateLimits.key, schema.rateLimits.windowStart], set: { count: sql`${schema.rateLimits.count} + 1` } })
      .returning({ count: schema.rateLimits.count });
    return row.count <= max;
  } catch (e) {
    console.error("shared rate limit unavailable; allowing:", (e as Error).message);
    return true;
  }
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}
