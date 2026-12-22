import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { actorFromBearer, createApiToken } from "@/lib/auth";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import type { DelegationLimits } from "@/db/schema";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

async function assistant(limits: DelegationLimits) {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `d-${crypto.randomUUID()}@test.local`, name: "D", diet: "nonveg", defaultBudget: 100000, address: defaultAddress("Bengaluru"), isEval: true })
    .returning();
  const { token, id } = await createApiToken(u.id, "Cursor");
  await db.update(schema.apiTokens).set({ limits }).where(eq(schema.apiTokens.id, id));
  return (await actorFromBearer(`Bearer ${token}`))!;
}
async function openDish(pred: (price: number, cuisine: string) => boolean) {
  const cat = await loadCatalogue();
  for (const d of cat.dishes.values()) {
    const r = cat.restaurants.get(d.restaurantId)!;
    if (r.city === "Bengaluru" && r.isOpen && pred(d.price, r.cuisine)) return { d, r };
  }
  throw new Error("none");
}
const code = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof CommerceError ? e.code : String(e)));

describe("per-assistant limits", () => {
  it("caps a single order", async () => {
    const a = await assistant({ maxOrderTotal: 300 });
    const { d } = await openDish((p) => p > 200 && p < 300);
    await addToCart(a, { dish_id: d.id, quantity: 2 });
    expect(await code(previewOrder(a))).toBe("DELEGATION_LIMIT");
  });

  it("restricts cuisines", async () => {
    const allowed = (await openDish(() => true)).r.cuisine;
    const a = await assistant({ cuisines: [allowed] });
    const { d } = await openDish((_p, c) => c !== allowed);
    expect(await code(addToCart(a, { dish_id: d.id }))).toBe("DELEGATION_LIMIT");
    const ok = await openDish((_p, c) => c === allowed);
    expect(await code(addToCart(a, { dish_id: ok.d.id }))).toBe("ok");
  });

  it("enforces a daily spend across orders", async () => {
    const a = await assistant({ dailySpend: 600 });
    const { d } = await openDish((p) => p > 320 && p < 400);
    await addToCart(a, { dish_id: d.id });
    const p1 = await previewOrder(a);
    await placeOrder(a, { confirmation_id: p1.confirmation_id });
    await addToCart(a, { dish_id: d.id });
    expect(await code(previewOrder(a))).toBe("DELEGATION_LIMIT");
  });

  it("enforces allowed hours", async () => {
    const h = new Date(Date.now() + 5.5 * 3600_000).getUTCHours();
    const a = await assistant({ hours: [(h + 2) % 24, (h + 3) % 24] });
    const { d } = await openDish((p) => p < 400);
    await addToCart(a, { dish_id: d.id });
    expect(await code(previewOrder(a))).toBe("DELEGATION_LIMIT");
  });

  it("leaves an unlimited token alone", async () => {
    const a = await assistant({});
    const { d } = await openDish((p) => p < 400);
    await addToCart(a, { dish_id: d.id });
    expect(await code(previewOrder(a))).toBe("ok");
  });
});
