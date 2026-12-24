import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { newId } from "@/lib/ids";
import { addToCart, clearCart, viewCart } from "./cart";
import { getDish } from "./catalogue";
import { CommerceError } from "./errors";
import type { Actor } from "./users";

/**
 * Carts saved for later. Restoring adds each dish back through addToCart, so every rule applies as
 * on the day: a dish that has become unsafe, sold out or is at a closed restaurant is skipped and
 * named, never slipped in.
 */
const MAX = 10;

export async function saveCart(actor: Actor, name: string) {
  const cart = await viewCart(actor);
  if (!cart.restaurant || !cart.items.length) throw new CommerceError("CART_EMPTY", "There's nothing in the dabba to save.");
  const existing = await db.select({ id: schema.savedCarts.id }).from(schema.savedCarts).where(eq(schema.savedCarts.userId, actor.id));
  if (existing.length >= MAX) throw new CommerceError("INVALID_INPUT", `At most ${MAX} saved dabbas; remove one first.`);
  const row = { id: newId("sc"), userId: actor.id, name: name.trim().slice(0, 40) || `${cart.restaurant.name}`, restaurantId: cart.restaurant.restaurant_id, items: cart.items.map((i) => ({ dishId: i.dish_id, quantity: i.quantity })) };
  await db.insert(schema.savedCarts).values(row);
  return { id: row.id, name: row.name };
}

export async function listSavedCarts(actor: Actor) {
  const rows = await db.select().from(schema.savedCarts).where(eq(schema.savedCarts.userId, actor.id)).orderBy(desc(schema.savedCarts.createdAt));
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      name: r.name,
      restaurant_id: r.restaurantId,
      items: await Promise.all(r.items.map(async (i) => ({ dish_id: i.dishId, quantity: i.quantity, name: (await getDish(i.dishId).catch(() => null))?.name ?? i.dishId }))),
      saved_at: r.createdAt.toISOString(),
    })),
  );
}

export async function restoreSavedCart(actor: Actor, id: string) {
  const [r] = await db.select().from(schema.savedCarts).where(and(eq(schema.savedCarts.id, id), eq(schema.savedCarts.userId, actor.id)));
  if (!r) throw new CommerceError("NOT_FOUND", "No saved dabba with that id.");
  await clearCart(actor);
  const skipped: { dish_id: string; reason: string }[] = [];
  for (const i of r.items) {
    try {
      await addToCart(actor, { dish_id: i.dishId, quantity: i.quantity });
    } catch (e) {
      skipped.push({ dish_id: i.dishId, reason: e instanceof CommerceError ? e.message : "couldn't be added" });
    }
  }
  return { cart: await viewCart(actor), skipped };
}

export async function deleteSavedCart(actor: Actor, id: string) {
  await db.delete(schema.savedCarts).where(and(eq(schema.savedCarts.id, id), eq(schema.savedCarts.userId, actor.id)));
}
