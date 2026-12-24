import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { viewCart } from "@/lib/commerce/cart";
import { CommerceError } from "@/lib/commerce/errors";
import { addGroupItem, closeGroup, createGroup, groupView, markGuestDone, tableFit } from "@/lib/commerce/groups";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

async function host(diet: "veg" | "nonveg", allergens: string[] = []) {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `g-${crypto.randomUUID()}@test.local`, name: "Host Person", diet, allergens, address: defaultAddress("Bengaluru"), isEval: true })
    .returning();
  return (await loadActor(u.id))!;
}
async function openRestaurantWith(pred: (allergens: string[], vegType: string) => boolean) {
  const cat = await loadCatalogue();
  return [...cat.restaurants.values()].find((r) => r.isOpen && r.city === "Bengaluru" && (cat.dishesByRestaurant.get(r.id) ?? []).some((d) => pred(d.allergens, d.vegType)))!;
}

afterAll(async () => {
  await pool.end();
});

describe("group orders", () => {
  it("lets guests add dishes to the host's cart, attributed by name", async () => {
    const h = await host("nonveg");
    const r = await openRestaurantWith(() => true);
    const g = await createGroup(h, r.id);
    const view = await groupView(g.id);
    const d = view.dishes[0];
    const after = await addGroupItem(g.id, { guest_name: "Priya", dish_id: d.dish_id, quantity: 2 });
    expect(after.guests).toEqual([{ name: "Priya", items: [{ name: d.name, quantity: 2, dish_id: d.dish_id, price: d.price * 2 }], total: d.price * 2, done: false }]);
    expect((await viewCart(h)).items[0]).toMatchObject({ dish_id: d.dish_id, quantity: 2 });
  });

  it("shows who is done picking, and when everyone is", async () => {
    const h = await host("nonveg");
    const r = await openRestaurantWith(() => true);
    const g = await createGroup(h, r.id);
    const d = (await groupView(g.id)).dishes[0];
    await expect(markGuestDone(g.id, "Nobody")).rejects.toThrow(/Pick something first/);
    await addGroupItem(g.id, { guest_name: "Asha", dish_id: d.dish_id });
    await addGroupItem(g.id, { guest_name: "Ravi", dish_id: d.dish_id });
    await markGuestDone(g.id, "Asha");
    let v = await groupView(g.id);
    expect(v.guests.map((x) => [x.name, x.done])).toEqual([["Asha", true], ["Ravi", false]]);
    expect(v.everyone_done).toBe(false);
    await markGuestDone(g.id, "Ravi");
    expect((await groupView(g.id)).everyone_done).toBe(true);
    await markGuestDone(g.id, "Ravi", false);
    v = await groupView(g.id);
    expect(v.everyone_done).toBe(false);
  });

  it("applies the guest's own allergies and diet", async () => {
    const h = await host("nonveg");
    const cat = await loadCatalogue();
    const r = await openRestaurantWith((a) => a.includes("dairy"));
    const g = await createGroup(h, r.id);
    const dairy = cat.dishesByRestaurant.get(r.id)!.find((d) => d.allergens.includes("dairy"))!;
    await expect(addGroupItem(g.id, { guest_name: "Sam", dish_id: dairy.id, allergens: ["milk"] })).rejects.toBeInstanceOf(CommerceError);
    const view = await groupView(g.id, { allergens: ["dairy"] });
    expect(view.dishes.every((d) => !d.allergens.includes("dairy"))).toBe(true);
  });

  it("still applies the host's rules to every guest's dish", async () => {
    const h = await host("veg", ["peanut"]);
    const cat = await loadCatalogue();
    const r = await openRestaurantWith((_a, v) => v === "nonveg");
    const g = await createGroup(h, r.id);
    const meat = cat.dishesByRestaurant.get(r.id)!.find((d) => d.vegType === "nonveg")!;
    await expect(addGroupItem(g.id, { guest_name: "Arjun", dish_id: meat.id })).rejects.toBeInstanceOf(CommerceError);
  });

  it("refuses dishes from another restaurant and closed groups", async () => {
    const h = await host("nonveg");
    const cat = await loadCatalogue();
    const [a, b] = [...cat.restaurants.values()].filter((r) => r.isOpen && r.city === "Bengaluru");
    const g = await createGroup(h, a.id);
    await expect(addGroupItem(g.id, { guest_name: "X", dish_id: cat.dishesByRestaurant.get(b.id)![0].id })).rejects.toBeInstanceOf(CommerceError);
    await closeGroup(h, g.id);
    await expect(addGroupItem(g.id, { guest_name: "X", dish_id: cat.dishesByRestaurant.get(a.id)![0].id })).rejects.toBeInstanceOf(CommerceError);
  });

  it("ranks restaurants by the worst-served person at the table", async () => {
    const h = await host("nonveg");
    const r = await openRestaurantWith(() => true);
    const g = await createGroup(h, r.id);
    const fit = await tableFit(g.id, [{ diet: "jain", allergens: ["gluten"] }]);
    expect(fit.members).toHaveLength(2);
    expect(fit.best.length).toBeGreaterThan(0);
    for (let i = 1; i < fit.best.length; i++) expect(fit.best[i - 1].worst_served.count).toBeGreaterThanOrEqual(fit.best[i].worst_served.count);
    // The worst-served person is the Jain, gluten-free guest, never the unrestricted host.
    expect(fit.best[0].worst_served.name).toBe("guest 1");
  });

  it("rejects unknown links", async () => {
    await expect(groupView("grp_nope")).rejects.toBeInstanceOf(CommerceError);
  });
});
