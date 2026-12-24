/**
 * pnpm backup: every table to backups/backup-<time>.json (gitignored), parents before children.
 * Neon also keeps point-in-time history; this is a copy you hold yourself, and restore:drill
 * proves it restores.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { db, pool } from "../src/db";
import { exportAll } from "../src/lib/backup";

const b = await exportAll(db);
mkdirSync("backups", { recursive: true });
const file = `backups/backup-${b.taken_at.replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify(b));
console.log(`${file}: ${b.tables.length} tables, ${b.tables.reduce((n, t) => n + t.rows.length, 0)} rows`);
await pool.end();
