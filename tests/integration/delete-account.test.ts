import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { DELETE } from "@/app/api/me/route";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { deleteAccount, deletionRefused, loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

afterAll(async () => {
  await pool.end();
});

describe("deleting an account", () => {
  it("refuses the shared demo accounts and an unconfirmed request", () => {
    expect(deletionRefused({ email: "asha@twiggy.test" }, "asha@twiggy.test")?.error).toBe("DEMO_ACCOUNT");
    expect(deletionRefused({ email: "me@example.com" }, "me@exampl.com")?.error).toBe("CONFIRMATION_MISMATCH");
    expect(deletionRefused({ email: "me@example.com" }, " ME@example.com ")).toBeNull();
  });

  it("removes the person and everything they own: cart, orders, chats", async () => {
    const [u] = await db.insert(schema.users).values({ email: `del-${crypto.randomUUID()}@test.local`, name: "D", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const dish = [...cat.restaurants.values()].filter((r) => r.city === "Bengaluru" && r.isOpen).flatMap((r) => cat.dishesByRestaurant.get(r.id) ?? []).find((d) => dishViolations(d, { diet: "veg", allergens: [] }).length === 0 && d.price < 400)!;
    await addToCart(actor, { dish_id: dish.id, quantity: 1 });
    const p = await previewOrder(actor);
    await placeOrder(actor, { confirmation_id: p.confirmation_id, acknowledgements: p.required_acknowledgements });
    await db.insert(schema.conversations).values({ userId: u.id });
    expect((await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id))).length).toBe(1);

    await deleteAccount(actor);
    expect(await db.select().from(schema.users).where(eq(schema.users.id, u.id))).toEqual([]);
    expect(await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id))).toEqual([]);
    expect(await db.select().from(schema.conversations).where(eq(schema.conversations.userId, u.id))).toEqual([]);
    expect(await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id))).toEqual([]);
  });

  it("an assistant's token can never delete the account", async () => {
    const res = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify({ diet: "veg" }) }));
    const { token } = (await res.json()) as { token: string };
    const r = await DELETE(new Request("http://localhost/api/me", { method: "DELETE", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ confirm: "x" }) }), undefined as never);
    expect(r.status).toBe(403);
  });
});
