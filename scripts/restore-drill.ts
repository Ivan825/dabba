/**
 * pnpm restore:drill: proves the latest backup restores. Creates an empty database next to the
 * current one, applies the migrations, restores backups/<latest>.json into it, compares every
 * table's row count with the backup, and drops the drill database.
 */
import { readdirSync, readFileSync } from "node:fs";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { connectTo, importAll, rowCounts, type Backup } from "../src/lib/backup";

const url = new URL(process.env.DATABASE_URL!);
const file = readdirSync("backups").filter((f) => f.endsWith(".json")).sort().pop();
if (!file) throw new Error("No backup in backups/; run pnpm backup first.");
const backup = JSON.parse(readFileSync(`backups/${file}`, "utf8")) as Backup;
const drillName = `dabba_restore_drill_${Date.now()}`;
const admin = new Client({ connectionString: url.toString() });
await admin.connect();
await admin.query(`create database ${drillName}`);
const drillUrl = new URL(url);
drillUrl.pathname = `/${drillName}`;
const drill = connectTo(drillUrl.toString());
let ok = false;
try {
  await migrate(drill.db, { migrationsFolder: "./drizzle" });
  await importAll(drill.db, backup);
  const counts = await rowCounts(drill.db);
  const wrong = backup.tables.filter((t) => counts[t.name] !== t.rows.length).map((t) => `${t.name}: backup ${t.rows.length}, restored ${counts[t.name]}`);
  ok = wrong.length === 0;
  console.log(ok ? `✅ restored ${file}: ${backup.tables.length} tables, every row count matches` : `❌ ${wrong.join("; ")}`);
} finally {
  await drill.close();
  await admin.query(`drop database ${drillName}`);
  await admin.end();
}
if (!ok) process.exitCode = 1;
