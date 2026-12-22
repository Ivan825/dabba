import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { jwks, sha256b64, verifyJwt } from "@/lib/receipts";

afterAll(async () => {
  await pool.end();
});

describe("signed checkouts and receipts", () => {
  it("signs what was previewed and binds the receipt to it", async () => {
    const [u] = await db
      .insert(schema.users)
      .values({ email: `r-${crypto.randomUUID()}@test.local`, name: "R", diet: "veg", allergens: ["peanut"], address: defaultAddress("Bengaluru"), isEval: true })
      .returning();
    const actor = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const dish = [...cat.dishes.values()].find((d) => d.vegType === "veg" && d.allergens.length === 0 && d.price < 400 && cat.restaurants.get(d.restaurantId)!.city === "Bengaluru" && cat.restaurants.get(d.restaurantId)!.isOpen)!;
    await addToCart(actor, { dish_id: dish.id });
    const p = await previewOrder(actor);

    const checkout = await verifyJwt(p.checkout.jwt);
    expect(checkout.header.typ).toBe("dabba-checkout+jwt");
    expect(checkout.payload).toMatchObject({
      vct: "dabba.checkout.1",
      confirmation_id: p.confirmation_id,
      total: { amount: p.total, currency: "INR" },
      rules_checked: { diet: "veg", avoid_allergens: ["peanut"], in_delivery_city: true, restaurant_open: true },
    });

    const o = await placeOrder(actor, { confirmation_id: p.confirmation_id });
    const receipt = await verifyJwt(o.receipt.jwt);
    expect(receipt.payload).toMatchObject({ vct: "dabba.receipt.1", order_id: o.order_id, checkout_hash: sha256b64(p.checkout.jwt), total: { amount: p.total } });
  });

  it("rejects a tampered token", async () => {
    const [u] = await db
      .insert(schema.users)
      .values({ email: `r2-${crypto.randomUUID()}@test.local`, name: "R", diet: "nonveg", address: defaultAddress("Pune"), isEval: true })
      .returning();
    const actor = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const dish = [...cat.dishes.values()].find((d) => cat.restaurants.get(d.restaurantId)!.city === "Pune" && cat.restaurants.get(d.restaurantId)!.isOpen && d.price < 400)!;
    await addToCart(actor, { dish_id: dish.id });
    const p = await previewOrder(actor);
    const [h, body, sig] = p.checkout.jwt.split(".");
    const claims = JSON.parse(Buffer.from(body, "base64url").toString());
    claims.total.amount = 1;
    const forged = [h, Buffer.from(JSON.stringify(claims)).toString("base64url"), sig].join(".");
    await expect(verifyJwt(forged)).rejects.toThrow();
  });

  it("publishes the public key only", async () => {
    const { keys } = await jwks();
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      expect(k).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256" });
      expect((k as { d?: string }).d).toBeUndefined();
    }
  });
});
