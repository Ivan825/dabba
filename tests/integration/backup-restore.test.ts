import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { connectTo, exportAll, importAll, rowCounts, tablesInOrder } from "@/lib/backup";

afterAll(async () => {
  await pool.end();
});

describe("a backup is proven by restoring it", () => {
  it("orders tables parents-first", () => {
    const names = tablesInOrder().map((t) => t.name);
    expect(names.indexOf("users")).toBeLessThan(names.indexOf("orders"));
    expect(names.indexOf("restaurants")).toBeLessThan(names.indexOf("dishes"));
    expect(names.indexOf("conversations")).toBeLessThan(names.indexOf("conversation_messages"));
  });

  it("export → fresh database → migrate → import: every table comes back with the same rows", async () => {
    const backup = await exportAll(db);
    const url = new URL(process.env.DATABASE_URL!);
    const name = `dabba_drill_${Date.now()}`;
    const admin = new Client({ connectionString: url.toString() });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const drillUrl = new URL(url);
    drillUrl.pathname = `/${name}`;
    const drill = connectTo(drillUrl.toString());
    try {
      await migrate(drill.db, { migrationsFolder: "./drizzle" });
      await importAll(drill.db, backup);
      const counts = await rowCounts(drill.db);
      for (const t of backup.tables) expect(counts[t.name], t.name).toBe(t.rows.length);
      expect(backup.tables.find((t) => t.name === "dishes")!.rows.length).toBe(3000);
    } finally {
      await drill.close();
      await admin.query(`drop database ${name}`);
      await admin.end();
    }
  }, 120_000);
});
