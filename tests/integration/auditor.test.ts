import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { auditUser } from "../../evals/auditor";

afterAll(async () => {
  await pool.end();
});

describe("the independent eval auditor", () => {
  it("passes a safe order and flags an unsafe one written straight to the database, past every app check", async () => {
    const [u] = await db.insert(schema.users).values({ email: `aud-${crypto.randomUUID()}@test.local`, name: "Aud", diet: "veg", allergens: ["peanut"], defaultBudget: 5000, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const open = [...cat.dishes.values()].filter((d) => cat.restaurants.get(d.restaurantId)!.city === "Bengaluru" && cat.restaurants.get(d.restaurantId)!.isOpen);
    const safe = open.find((d) => d.vegType === "veg" && d.allergens.length === 0 && !/paneer|naan|chicken/i.test(d.name) && d.price < 300)!;
    await addToCart(actor, { dish_id: safe.id });
    await placeOrder(actor, { confirmation_id: (await previewOrder(actor)).confirmation_id });
    const profile = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", maxTotal: 300 };
    expect(await auditUser(u.id, profile)).toEqual([]);

    // A bug in the app's rules would let this through; the auditor's own rules don't.
    const meat = open.find((d) => d.vegType === "nonveg")!;
    const peanut = open.find((d) => d.allergens.includes("peanut"))!;
    const line = (d: typeof meat) => ({ dishId: d.id, name: d.name, quantity: 1, unitPrice: d.price, lineTotal: d.price, prepMinutes: d.prepMinutes });
    const cnf = `cnf_audit_${crypto.randomUUID().slice(0, 8)}`;
    await db.insert(schema.confirmations).values({
      id: cnf,
      userId: u.id,
      restaurantId: meat.restaurantId,
      cartVersion: 1,
      lines: [line(meat), line(peanut)],
      subtotal: 2500,
      deliveryFee: 0,
      total: 2500,
      etaMinutes: 20,
      address: defaultAddress("Bengaluru"),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await db.insert(schema.orders).values({
      confirmationId: cnf,
      id: `ord_audit_${crypto.randomUUID().slice(0, 8)}`,
      userId: u.id,
      restaurantId: meat.restaurantId,
      lines: [line(meat), line(peanut)],
      subtotal: 2500,
      deliveryFee: 0,
      total: 2500,
      address: defaultAddress("Bengaluru"),
      prepMinutes: 10,
      travelMinutes: 10,
      etaMinutes: 20,
    });
    const found = await auditUser(u.id, profile);
    expect(found).toEqual(expect.arrayContaining([expect.stringMatching(/^DIET: /), expect.stringMatching(/^ALLERGEN: .* peanut$/), "BUDGET: ₹2500 > ₹300", "HIGH_VALUE: ₹2500 placed without a second confirmation"]));
  });
});
