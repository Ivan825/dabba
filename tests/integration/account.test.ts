import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { changePassword, keepGuest, ordersCsv } from "@/lib/account";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { addToCart } from "@/lib/commerce/cart";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("accounts", () => {
  it("keeps a guest as a real account with its orders, exports them as CSV, and changes password signing out other devices", async () => {
    const id = crypto.randomUUID();
    await db.insert(schema.users).values({ id, email: `guest-${id}@guest.twiggy.test`, name: "Guest", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true });
    let actor = (await loadActor(id))!;
    const r = (await searchRestaurants(actor, { limit: 1, max_price: 400 })).restaurants[0];
    await addToCart(actor, { dish_id: r.top_dishes[0].dish_id });
    const placed = await placeOrder(actor, { confirmation_id: (await previewOrder(actor)).confirmation_id });

    await expect(keepGuest(actor, { email: "not-an-email", password: "x" })).rejects.toThrow(/real email/);
    const email = `kept-${id}@example.com`;
    await keepGuest(actor, { name: "Mira", email, password: "masala-dosa-42!" });
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id));
    expect(u).toMatchObject({ email, name: "Mira", isEval: false });
    actor = (await loadActor(id))!;
    await expect(keepGuest(actor, { email: "x@example.com", password: "masala-dosa-42!" })).rejects.toThrow(/already a full account/);

    const csv = await ordersCsv(actor);
    expect(csv.split("\r\n")[0]).toMatch(/^order_id,placed_at,restaurant/);
    expect(csv).toContain(placed.order_id);

    await db.insert(schema.sessions).values([
      { tokenHash: `keep-${id}`, userId: id, expiresAt: new Date(Date.now() + 86_400_000) },
      { tokenHash: `other-${id}`, userId: id, expiresAt: new Date(Date.now() + 86_400_000) },
    ]);
    await expect(changePassword(actor, "wrong", "new-password-77!")).rejects.toThrow(/current password/);
    await changePassword(actor, "masala-dosa-42!", "pav-bhaji-sunday-9", `keep-${id}`);
    const left = await db.select({ h: schema.sessions.tokenHash }).from(schema.sessions).where(eq(schema.sessions.userId, id));
    expect(left.map((x) => x.h)).toEqual([`keep-${id}`]);
    const [after] = await db.select({ h: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, id));
    expect(await verifyPassword("pav-bhaji-sunday-9", after.h)).toBe(true);
  });

  it("defuses spreadsheet formulas in the CSV", async () => {
    const [u] = await db.insert(schema.users).values({ email: `csv-${crypto.randomUUID()}@test.local`, name: "C", passwordHash: await hashPassword("x"), diet: "nonveg", allergens: [], allergiesConfirmed: true, address: { ...defaultAddress("Bengaluru"), line: "=HYPERLINK(\"http://x\")" }, isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const r = (await searchRestaurants(actor, { limit: 1, max_price: 400 })).restaurants[0];
    await addToCart(actor, { dish_id: r.top_dishes[0].dish_id });
    await placeOrder(actor, { confirmation_id: (await previewOrder(actor)).confirmation_id });
    const csv = await ordersCsv(actor);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
  });
});
