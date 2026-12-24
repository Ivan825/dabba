import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, clearCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

async function cartWorth(actor: Awaited<ReturnType<typeof loadActor>>, min: number) {
  const cat = await loadCatalogue();
  const r = [...cat.restaurants.values()].find((x) => x.isOpen && x.city === "Bengaluru" && (cat.dishesByRestaurant.get(x.id) ?? []).some((d) => d.price >= 150 && d.price <= 400))!;
  const d = cat.dishesByRestaurant.get(r.id)!.find((x) => x.price >= 150 && x.price <= 400)!;
  await clearCart(actor!);
  await addToCart(actor!, { dish_id: d.id, quantity: Math.ceil(min / d.price) });
}

describe("promo codes", () => {
  it("take the discount off the total, work once, first-order codes only first, and are rechecked when placing", async () => {
    const [u] = await db.insert(schema.users).values({ email: `promo-${crypto.randomUUID()}@test.local`, name: "P", diet: "nonveg", allergens: [], allergiesConfirmed: true, defaultBudget: 5000, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    await cartWorth(actor, 450);
    await expect(previewOrder(actor, { promo_code: "FREEFOOD" })).rejects.toThrow(/isn't a promo code/);
    const plain = await previewOrder(actor);
    const p = await previewOrder(actor, { promo_code: " firstdabba " });
    expect(p.promo).toMatchObject({ code: "FIRSTDABBA" });
    expect(p.total).toBe(plain.total - p.promo!.discount);
    expect(p.promo!.discount).toBe(Math.min(100, Math.floor(plain.subtotal * 0.2)));
    // Two previews with the same code: only the first placed order gets it.
    const p2 = await previewOrder(actor, { promo_code: "FIRSTDABBA" });
    const placed = await placeOrder(actor, { confirmation_id: p.confirmation_id });
    expect(placed.total).toBe(p.total);
    expect(placed.promo).toMatchObject({ code: "FIRSTDABBA" });
    await cartWorth(actor, 450);
    await expect(previewOrder(actor, { promo_code: "FIRSTDABBA" })).rejects.toThrow(/first order only/);
    await expect(placeOrder(actor, { confirmation_id: p2.confirmation_id })).rejects.toThrow();
    // DABBA50 needs ₹400 of food.
    await cartWorth(actor, 150);
    const small = await previewOrder(actor).then((x) => x.subtotal);
    if (small < 400) await expect(previewOrder(actor, { promo_code: "DABBA50" })).rejects.toThrow(/₹400 or more/);
    await cartWorth(actor, 450);
    const d50 = await previewOrder(actor, { promo_code: "DABBA50" });
    expect(d50.promo!.discount).toBe(50);
    await placeOrder(actor, { confirmation_id: d50.confirmation_id });
    await cartWorth(actor, 450);
    await expect(previewOrder(actor, { promo_code: "DABBA50" })).rejects.toThrow(/already used/);
  });
});
