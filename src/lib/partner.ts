import { and, desc, eq, gte } from "drizzle-orm";
import { isSandboxed, sandboxUser } from "@/lib/sandbox";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { minutesRemaining, statusAt } from "@/lib/commerce/simulator";
import { setSoldOut, soldOutIds } from "@/lib/commerce/sold-out";
import type { Actor } from "@/lib/commerce/users";

/**
 * The restaurant partner's side: today's orders for their kitchen (dishes, who each is for, first
 * name only, never an address or email) and their menu, where they mark dishes sold out.
 * Works on the web and over MCP with the partner's own token; every change is audited.
 */
function restaurantOf(actor: Actor) {
  if (actor.role !== "partner" || !actor.partnerRestaurantId) throw new CommerceError("FORBIDDEN", "This is for restaurant partner accounts.");
  return actor.partnerRestaurantId;
}

export async function partnerOrders(actor: Actor, now = new Date()) {
  const rid = restaurantOf(actor);
  const rows = await db
    .select({ o: schema.orders, name: schema.users.name })
    .from(schema.orders)
    .innerJoin(schema.users, eq(schema.users.id, schema.orders.userId))
    .where(and(eq(schema.orders.restaurantId, rid), gte(schema.orders.placedAt, new Date(now.getTime() - 86_400_000)), isSandboxed(actor) ? sandboxUser : undefined))
    .orderBy(desc(schema.orders.placedAt))
    .limit(50);
  return rows.map(({ o, name }) => {
    const status = o.status === "CANCELLED" ? "CANCELLED" : statusAt(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now);
    return {
      order_id: o.id,
      customer: name.split(" ")[0],
      status,
      placed_at: o.placedAt.toISOString(),
      items: o.lines.map((l) => ({ name: l.name, quantity: l.quantity, ...(l.for?.length ? { for: l.for } : {}) })),
      total: o.total,
      minutes_to_delivery: status === "CANCELLED" ? null : minutesRemaining(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now),
    };
  });
}

export async function partnerMenu(actor: Actor) {
  const rid = restaurantOf(actor);
  const cat = await loadCatalogue();
  const r = cat.restaurants.get(rid);
  if (!r) throw new CommerceError("NOT_FOUND", "Your restaurant isn't in the catalogue.");
  const out = await soldOutIds(isSandboxed(actor), true);
  return {
    restaurant: { restaurant_id: r.id, name: r.name, city: r.city, cuisine: r.cuisine },
    dishes: (cat.dishesByRestaurant.get(rid) ?? []).map((d) => ({ dish_id: d.id, name: d.name, price: d.price, veg_type: d.vegType, allergens: d.allergens, sold_out: out.has(d.id) })),
  };
}

export async function partnerSetSoldOut(actor: Actor, dishId: string, soldOut: boolean) {
  const rid = restaurantOf(actor);
  const result = await setSoldOut(rid, dishId, soldOut, actor.id, { sandbox: isSandboxed(actor) });
  await audit({ actorId: actor.id, actorRole: actor.delegation ? `partner via ${actor.delegation.label}` : "partner", action: soldOut ? "dish.sold_out" : "dish.back_in_stock", target: result.dish_id, detail: { restaurant: rid } });
  return result;
}
