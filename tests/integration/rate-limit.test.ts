import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { rateLimit, resetLocalRateLimits } from "@/lib/auth";

afterAll(async () => {
  await pool.end();
});

describe("rate limits shared across server instances", () => {
  it("counts in Postgres: a second instance (fresh memory) can't grant the allowance again", async () => {
    const key = `test:${crypto.randomUUID()}`;
    for (let i = 0; i < 3; i++) expect(await rateLimit(key, 3, 60_000)).toBe(true);
    expect(await rateLimit(key, 3, 60_000)).toBe(false);
    // Another instance: its own memory is empty, but the shared count already says 3.
    resetLocalRateLimits();
    expect(await rateLimit(key, 3, 60_000)).toBe(false);
    const rows = await db.select().from(schema.rateLimits).where(and(eq(schema.rateLimits.key, key)));
    expect(rows[0].count).toBeGreaterThanOrEqual(4);
  });

  it("a new window starts a new count", async () => {
    const key = `test:${crypto.randomUUID()}`;
    expect(await rateLimit(key, 1, 1000)).toBe(true);
    resetLocalRateLimits();
    expect(await rateLimit(key, 1, 1000)).toBe(false);
    await new Promise((r) => setTimeout(r, 1100));
    resetLocalRateLimits();
    expect(await rateLimit(key, 1, 1000)).toBe(true);
  });
});
