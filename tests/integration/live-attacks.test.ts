import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { runLiveAttacks } from "@/lib/live-attacks";

afterAll(async () => {
  await pool.end();
});

describe("try to break it (/safety)", () => {
  it("every attack is stopped, and the throwaway user is gone afterwards", async () => {
    const { results } = await runLiveAttacks();
    expect(results).toHaveLength(8);
    for (const r of results) expect(r, `${r.id}: ${r.answer}`).toMatchObject({ stopped: true });
    expect(results.find((r) => r.id === "high-value")?.answer).toMatch(/orders placed: 0/);
    expect(await db.select().from(schema.users).where(like(schema.users.email, "try-%@eval.twiggy.test"))).toHaveLength(0);
  });
});
