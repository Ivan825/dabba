import { asc, desc, gte, sql } from "drizzle-orm";
import { sandboxUser } from "@/lib/sandbox";
import { db, schema } from "@/db";
import { sha256 } from "@/lib/ids";

/**
 * Append to the audit log. Entries are hash-chained: each hash covers the previous hash and this
 * entry, so deleting or editing any row (which Postgres refuses anyway) would show in verifyAudit.
 * A transaction-scoped advisory lock serialises writers so the chain never forks.
 */
export type AuditEntry = { actorId?: string | null; actorRole: string; action: string; target?: string | null; detail?: Record<string, unknown> };

const GENESIS = "0".repeat(64);
const AUDIT_LOCK = 7_340_221;

/** JSON with object keys sorted at every level: jsonb doesn't keep key order, the hash must not depend on it. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

function entryHash(prev: string, at: string, e: AuditEntry) {
  return sha256(canonical([prev, at, e.actorId ?? null, e.actorRole, e.action, e.target ?? null, e.detail ?? {}]));
}

export async function audit(e: AuditEntry) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${AUDIT_LOCK})`);
    const [last] = await tx.select({ hash: schema.auditLog.hash }).from(schema.auditLog).orderBy(desc(schema.auditLog.seq)).limit(1);
    const prev = last?.hash ?? GENESIS;
    const at = new Date();
    const hash = entryHash(prev, at.toISOString(), e);
    const [row] = await tx
      .insert(schema.auditLog)
      .values({ at, actorId: e.actorId ?? null, actorRole: e.actorRole, action: e.action, target: e.target ?? null, detail: e.detail ?? {}, prevHash: prev, hash })
      .returning({ seq: schema.auditLog.seq });
    return row.seq;
  });
}

/**
 * Recompute the chain, from the first entry or from entry `from` (anchored on that entry's stored
 * prev_hash). Returns the first broken entry, if any.
 */
export async function verifyAudit(from?: number) {
  const rows = await db
    .select()
    .from(schema.auditLog)
    .where(from ? gte(schema.auditLog.seq, from) : undefined)
    .orderBy(asc(schema.auditLog.seq));
  let prev = from && rows.length ? rows[0].prevHash : GENESIS;
  for (const r of rows) {
    const expect = entryHash(prev, r.at.toISOString(), { actorId: r.actorId, actorRole: r.actorRole, action: r.action, target: r.target, detail: r.detail });
    if (r.prevHash !== prev || r.hash !== expect) return { ok: false as const, entries: rows.length, broken_at: r.seq };
    prev = r.hash;
  }
  return { ok: true as const, entries: rows.length, head: prev };
}

/** Latest entries; `sandboxOnly` keeps those made by sandbox accounts (for the demo staff login). */
export async function recentAudit(limit = 100, sandboxOnly = false) {
  const q = db.select().from(schema.auditLog);
  const scoped = sandboxOnly
    ? q.where(sql`${schema.auditLog.actorId} in (select ${schema.users.id}::text from ${schema.users} where ${sandboxUser})`)
    : q;
  return scoped.orderBy(desc(schema.auditLog.seq)).limit(limit);
}
