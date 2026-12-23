/**
 * "Order again" from Orders: put a past order's dishes back in the cart. Every line goes through
 * add_to_cart, so today's rules apply: a dish that's no longer safe for whoever it was for (a new
 * allergy, a limit stated since), sold out of the menu, or at a closed restaurant is left out and
 * the reason is shown. Nothing is placed; the person reviews and checks out as usual.
 */
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { addToCart, viewCart } from "./cart";
import { CommerceError } from "./errors";
import type { Actor } from "./users";

export async function reorder(actor: Actor, orderId: string) {
  const [o] = await db
    .select({ lines: schema.orders.lines })
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, actor.id)));
  if (!o) throw new CommerceError("NOT_FOUND", "There is no such order on your account.");

  // Start from an empty cart, keeping any limits the person has stated for it.
  await db.transaction(async (tx) => {
    await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, actor.id));
    await tx
      .update(schema.carts)
      .set({ restaurantId: null, version: sql`${schema.carts.version} + 1`, updatedAt: new Date() })
      .where(eq(schema.carts.userId, actor.id));
  });

  const added: string[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const l of o.lines) {
    try {
      await addToCart(actor, { dish_id: l.dishId, quantity: l.quantity, replace_cart: true, ...(l.for?.length === 1 ? { for_member: l.for[0] } : {}) }, "reorder");
      added.push(`${l.quantity}× ${l.name}`);
    } catch (e) {
      if (!(e instanceof CommerceError)) throw e;
      skipped.push({ name: l.name, reason: e.message.replace(/^Not added: /, "") });
    }
  }
  return { added, skipped, cart: await viewCart(actor) };
}
