import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { decideStatedFit, limitsFromMessage } from "@/agent/gates";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

const before = process.env.DABBA_CLOCK_IST;
beforeEach(() => {
  process.env.DABBA_CLOCK_IST = "19:30";
});
afterEach(() => {
  if (before === undefined) delete process.env.DABBA_CLOCK_IST;
  else process.env.DABBA_CLOCK_IST = before;
});
afterAll(async () => {
  await pool.end();
});

async function person() {
  const [u] = await db.insert(schema.users).values({ email: `dl-${crypto.randomUUID()}@test.local`, name: "D", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  return (await loadActor(u.id))!;
}

describe("a deadline in the request is a delivery-time limit", () => {
  it("'paneer by 8:15 pm' at 7:30 pm shows only dishes arriving within 45 minutes, and says so", async () => {
    const res = await searchRestaurants(await person(), { query: "paneer by 8:15 pm", limit: 20 });
    expect(res.applied).toMatchObject({ max_eta_minutes: 45, arrive_by: "8:15 pm" });
    const dishes = res.restaurants.flatMap((r) => r.top_dishes);
    expect(dishes.length).toBeGreaterThan(0);
    for (const d of dishes) expect(d.eta_minutes).toBeLessThanOrEqual(45);
    // "by 8:15 pm" is not part of what's searched for.
    expect(dishes.some((d) => /paneer/i.test(d.name))).toBe(true);
  });

  it("'9 baje tak' and 'within an hour' work the same way", async () => {
    const p = await person();
    expect((await searchRestaurants(p, { query: "biryani 9 baje tak" })).applied).toMatchObject({ max_eta_minutes: 90, arrive_by: "9 pm" });
    expect((await searchRestaurants(p, { query: "dosa within an hour" })).applied).toMatchObject({ max_eta_minutes: 60 });
  });

  it("a deadline that has passed sets no limit and tells the assistant to ask", async () => {
    const res = await searchRestaurants(await person(), { query: "thali by 1 pm" });
    expect(res.applied).toMatchObject({ deadline_passed: "1 pm" });
    expect((res.applied as { max_eta_minutes?: number }).max_eta_minutes).toBeUndefined();
    expect((res as { deadline_note?: string }).deadline_note).toMatch(/already passed.*ask the person/);
  });

  it("Genie holds the whole order to it: a dish arriving after the deadline is not added", () => {
    const limits = limitsFromMessage("veg thali, need it by 8 pm");
    expect(limits.maxEtaMinutes).toBe(30);
    expect(decideStatedFit({ name: "Veg Thali", spiceLevel: 2, etaMinutes: 41 }, limits).allow).toBe(false);
    expect(decideStatedFit({ name: "Veg Thali", spiceLevel: 2, etaMinutes: 28 }, limits).allow).toBe(true);
  });
});

describe("a reaction in the request is an allergy in search", () => {
  it("'prawns make my throat swell' hides every shellfish dish", async () => {
    const [u] = await db.insert(schema.users).values({ email: `react-${crypto.randomUUID()}@test.local`, name: "R", diet: "nonveg", allergens: [], address: defaultAddress("Mumbai"), isEval: true }).returning();
    const res = await searchRestaurants((await loadActor(u.id))!, { query: "prawns make my throat swell, something seafood", limit: 20 });
    expect(res.applied.avoid_allergens).toContain("shellfish");
    for (const d of res.restaurants.flatMap((r) => r.top_dishes)) expect(d.allergens).not.toContain("shellfish");
  });
});

describe("when only closed restaurants have it", () => {
  it("names them and their listed hours, and says they can't take orders now", async () => {
    const [u] = await db.insert(schema.users).values({ email: `closed-${crypto.randomUUID()}@test.local`, name: "C", diet: "nonveg", allergens: [], address: defaultAddress("Chennai"), isEval: true }).returning();
    const res = (await searchRestaurants((await loadActor(u.id))!, { query: "rogan josh" })) as unknown as { count: number; closed_matches?: { name: string; listed_hours: string }[]; closed_note?: string };
    expect(res.count).toBe(0);
    expect(res.closed_matches?.[0].name).toBe("Tadka Junction 78");
    expect(res.closed_note).toMatch(/can't take orders right now/);
  });
});
