import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { runGenieTurn } from "@/agent/genie";
import { db, pool, schema } from "@/db";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});
afterEach(() => {
  delete process.env.GENIE_DAILY_BUDGET_CENTS;
  delete process.env.GENIE_SITE_DAILY_BUDGET_CENTS;
});

const istDay = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function person(email: string, spentCents: number) {
  const [u] = await db
    .insert(schema.users)
    .values({ email, name: "Budget", diet: "veg", address: defaultAddress("Pune"), isEval: true })
    .returning();
  if (spentCents) await db.insert(schema.llmUsage).values({ userId: u.id, day: istDay(), costMicroUsd: spentCents * 10_000 });
  return (await loadActor(u.id))!;
}
const lastGuard = async (userId: string) =>
  (await db.select().from(schema.guardrailEvents).where(and(eq(schema.guardrailEvents.userId, userId), eq(schema.guardrailEvents.tool, "genie"))))[0]?.code;

// Both checks run before any model call, so these tests need no API key.
describe("Genie's daily caps", () => {
  it("stops every account once the site's shared budget is used up", async () => {
    process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "0";
    const a = await person(`b-${crypto.randomUUID()}@test.local`, 0);
    const r = await runGenieTurn({ actor: a, userText: "something spicy" });
    expect(r.text).toMatch(/resting for today/);
    expect(r.costUsd).toBe(0);
    expect(await lastGuard(a.id)).toBe("GENIE_SITE_BUDGET");
  });

  it("gives guests half the per-account budget", async () => {
    process.env.GENIE_DAILY_BUDGET_CENTS = "100";
    process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "100000000";
    const guest = await person(`guest-${crypto.randomUUID()}@guest.twiggy.test`, 60);
    const r = await runGenieTurn({ actor: guest, userText: "something spicy" });
    expect(r.text).toMatch(/usage limit for this account/);
    expect(await lastGuard(guest.id)).toBe("GENIE_ACCOUNT_BUDGET");
  });
});
