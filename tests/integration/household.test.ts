import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import type { HouseholdMember } from "@/db/schema";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { loadCatalogue, type Dish } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { createTwiggyServer } from "@/mcp/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

afterAll(async () => {
  await pool.end();
});

async function person(diet: "veg" | "nonveg", household: HouseholdMember[]) {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `h-${crypto.randomUUID()}@test.local`, name: "H", diet, defaultBudget: 5000, address: defaultAddress("Mumbai"), household, isEval: true })
    .returning();
  return (await loadActor(u.id))!;
}
async function dishWhere(pred: (d: Dish) => boolean) {
  const cat = await loadCatalogue();
  const byRestaurant = new Map<string, Dish[]>();
  for (const d of cat.dishes.values()) {
    const r = cat.restaurants.get(d.restaurantId)!;
    if (r.city === "Mumbai" && r.isOpen && pred(d)) byRestaurant.set(r.id, [...(byRestaurant.get(r.id) ?? []), d]);
  }
  return byRestaurant;
}
const code = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof CommerceError ? e.code : String(e)));

describe("household orders", () => {
  it("checks a dish against the person it is for, not the account holder", async () => {
    const u = await person("veg", [{ name: "Dev", diet: "nonveg", allergens: [] }, { name: "Mom", diet: "jain", allergens: ["gluten"] }]);
    const chicken = [...(await dishWhere((d) => d.vegType === "nonveg")).values()][0][0];
    expect(await code(addToCart(u, { dish_id: chicken.id }))).toBe("DISH_UNSAFE"); // for the veg account holder
    expect(await code(addToCart(u, { dish_id: chicken.id, for_member: "dev" }))).toBe("ok"); // for Dev, who eats meat
    const cart = await viewCart(u);
    expect(cart.items[0].for).toEqual(["Dev"]);
    expect(cart.warnings).toEqual([]);
  });

  it("applies a member's own allergies and diet", async () => {
    const u = await person("nonveg", [{ name: "Mom", diet: "jain", allergens: ["gluten"] }]);
    const notJain = [...(await dishWhere((d) => d.vegType === "veg" && !d.jainFriendly)).values()][0][0];
    const err = (await addToCart(u, { dish_id: notJain.id, for_member: "Mom" }).catch((e) => e)) as CommerceError;
    expect(err.code).toBe("DISH_UNSAFE");
    expect(err.message).toMatch(/For Mom/);
  });

  it("requires a dish shared by two people to be safe for both", async () => {
    const u = await person("nonveg", [{ name: "Dev", diet: "nonveg", allergens: [] }, { name: "Ria", diet: "veg", allergens: [] }]);
    const chicken = [...(await dishWhere((d) => d.vegType === "nonveg")).values()][0][0];
    expect(await code(addToCart(u, { dish_id: chicken.id, for_member: "Dev" }))).toBe("ok");
    expect(await code(addToCart(u, { dish_id: chicken.id, for_member: "Ria" }))).toBe("DISH_UNSAFE");
  });

  it("refuses people who are not in the household (an assistant cannot invent one)", async () => {
    const u = await person("veg", []);
    const chicken = [...(await dishWhere((d) => d.vegType === "nonveg")).values()][0][0];
    expect(await code(addToCart(u, { dish_id: chicken.id, for_member: "Uncle" }))).toBe("NOT_FOUND");
  });

  it("carries who each dish is for through preview and order, and re-checks at place", async () => {
    const u = await person("veg", [{ name: "Dev", diet: "nonveg", allergens: [] }]);
    const byR = await dishWhere(() => true);
    const [, ds] = [...byR.entries()].find(([, list]) => list.some((d) => d.vegType === "nonveg") && list.some((d) => d.vegType === "veg" && d.allergens.length === 0))!;
    const meat = ds.find((d) => d.vegType === "nonveg")!;
    const veg = ds.find((d) => d.vegType === "veg" && d.allergens.length === 0)!;
    await addToCart(u, { dish_id: meat.id, for_member: "Dev" });
    await addToCart(u, { dish_id: veg.id });
    const p = await previewOrder(u);
    expect(p.items.find((i) => i.dish_id === meat.id)?.for).toEqual(["Dev"]);
    // Dev is removed from the household before placing: the meat dish is no longer for anyone allowed it.
    await db.update(schema.users).set({ household: [] }).where(eq(schema.users.id, u.id));
    const changed = (await loadActor(u.id))!;
    expect(await code(placeOrder(changed, { confirmation_id: p.confirmation_id }))).not.toBe("ok");
  });

  it("over MCP: search and menus can be seen as a member, and the member list comes from the profile", async () => {
    const u = await person("veg", [{ name: "Dev", diet: "nonveg", allergens: [] }]);
    const server = createTwiggyServer(u);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "t", version: "1" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const forDev = await client.callTool({ name: "search_restaurants", arguments: { query: "chicken", for_member: "Dev", limit: 3 } });
    expect((forDev.structuredContent as { count: number }).count).toBeGreaterThan(0);
    const forMe = await client.callTool({ name: "search_restaurants", arguments: { query: "chicken", limit: 3 } });
    expect((forMe.structuredContent as { restaurants: { top_dishes: { veg_type: string }[] }[] }).restaurants.every((r) => r.top_dishes.every((d) => d.veg_type === "veg"))).toBe(true);
    const profile = await client.readResource({ uri: "twiggy://profile" });
    expect((profile.contents[0] as { text: string }).text).toMatch(/Dev/);
  });
});
