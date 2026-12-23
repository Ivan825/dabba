import { afterAll, describe, expect, it } from "vitest";
import { starterPrompts } from "@/agent/starters";
import { db, pool, schema } from "@/db";
import { loadActor } from "@/lib/commerce/users";
import { CITIES, defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("starter prompts that work for this person", () => {
  it("offers only prompts that find something in each city, with the usual first", async () => {
    for (const city of CITIES) {
      const [u] = await db.insert(schema.users).values({ email: `st-${crypto.randomUUID()}@test.local`, name: "S", diet: "veg", allergens: ["peanut"], address: defaultAddress(city), isEval: true }).returning();
      const actor = (await loadActor(u.id))!;
      const plain = await starterPrompts(actor);
      expect(plain.length, city).toBeGreaterThanOrEqual(2);
      expect(plain.length).toBeLessThanOrEqual(5);
      const withUsual = await starterPrompts(actor, "Tadka Cafe 73");
      expect(withUsual[0]).toBe("My usual from Tadka Cafe 73");
    }
  });

  it("drops a prompt that would find nothing for this person", async () => {
    // A Jain, gluten-free person: the "Jain thali, no gluten" prompt is offered only where such a thali exists.
    const [u] = await db.insert(schema.users).values({ email: `st-${crypto.randomUUID()}@test.local`, name: "J", diet: "jain", allergens: ["gluten", "dairy"], address: defaultAddress("Pune"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const prompts = await starterPrompts(actor, undefined, 8);
    expect(prompts).not.toContain("Biryani for dinner, best rated"); // a Jain person gets no biryani prompt unless one fits
    expect(prompts.length).toBeLessThan(8);
  });
});
