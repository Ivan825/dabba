import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";

/**
 * Backups that are proven by restoring them. exportAll() reads every table, parents before
 * children (following foreign keys); importAll() writes them into an empty database in the same
 * order; compareCounts() checks every table came back whole. scripts/backup.ts and
 * scripts/restore-drill.ts use these; a test runs the drill on every CI run.
 */
const SKIP = new Set(["rate_limits", "webauthn_challenges", "sessions"]); // short-lived; not worth restoring

export type Backup = { taken_at: string; tables: { name: string; rows: Record<string, unknown>[] }[] };

/** Every table in schema.ts, ordered so each comes after the tables it references. */
export function tablesInOrder(): { name: string; table: PgTable }[] {
  const tables = (Object.values(schema) as unknown[]).filter((v): v is PgTable => v instanceof PgTable);
  const byName = new Map(tables.map((t) => [getTableConfig(t).name, t]));
  const deps = new Map([...byName].map(([name, t]) => [name, new Set(getTableConfig(t).foreignKeys.map((fk) => getTableConfig(fk.reference().foreignTable).name).filter((n) => n !== name))]));
  const out: string[] = [];
  const visit = (n: string, seen = new Set<string>()) => {
    if (out.includes(n) || seen.has(n)) return;
    seen.add(n);
    for (const d of deps.get(n) ?? []) visit(d, seen);
    out.push(n);
  };
  for (const n of byName.keys()) visit(n);
  return out.filter((n) => !SKIP.has(n)).map((name) => ({ name, table: byName.get(name)! }));
}

export async function exportAll(db: NodePgDatabase<typeof schema>): Promise<Backup> {
  const tables = [];
  for (const { name, table } of tablesInOrder()) tables.push({ name, rows: (await db.select().from(table)) as Record<string, unknown>[] });
  return { taken_at: new Date().toISOString(), tables };
}

/** Writes a backup into an empty, migrated database. Dates come back as Date objects. */
export async function importAll(db: NodePgDatabase<typeof schema>, backup: Backup) {
  const order = tablesInOrder();
  for (const { name, table } of order) {
    const rows = backup.tables.find((t) => t.name === name)?.rows ?? [];
    const cols = getTableConfig(table).columns;
    const revive = (r: Record<string, unknown>) => {
      const o: Record<string, unknown> = { ...r };
      for (const c of cols) {
        const key = Object.keys(table).find((k) => (table as unknown as Record<string, { name?: string }>)[k]?.name === c.name) ?? c.name;
        if (c.getSQLType().startsWith("timestamp") && typeof o[key] === "string") o[key] = new Date(o[key] as string);
      }
      return o;
    };
    for (let i = 0; i < rows.length; i += 500) await db.insert(table).values(rows.slice(i, i + 500).map(revive) as never);
  }
}

export async function rowCounts(db: NodePgDatabase<typeof schema>) {
  const out: Record<string, number> = {};
  for (const { name, table } of tablesInOrder()) out[name] = ((await db.select().from(table)) as unknown[]).length;
  return out;
}

/** A database of its own, for the drill: connect to a URL and get a drizzle handle plus a closer. */
export function connectTo(url: string) {
  const pool = new Pool({ connectionString: url, max: 4 });
  pool.on("error", () => {});
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}
