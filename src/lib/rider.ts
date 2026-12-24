import { randomInt } from "node:crypto";
import { isSandboxEmail, isSandboxed, sandboxUser } from "@/lib/sandbox";
import { and, desc, eq, gte, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/auth";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { minutesRemaining, statusAt, timeline } from "@/lib/commerce/simulator";
import type { Actor } from "@/lib/commerce/users";

/**
 * The rider's side. Riders see deliveries in their city that are cooking or on the way, take one,
 * and hand it over by entering the four-digit code the customer reads out (only the customer's
 * order page shows it). They see the drop area, never the street address or the customer's name.
 */
function requireRider(actor: Actor) {
  if (actor.role !== "rider") throw new CommerceError("FORBIDDEN", "This is for dabba rider accounts.");
}

export async function riderDeliveries(actor: Actor, now = new Date()) {
  requireRider(actor);
  const cat = await loadCatalogue();
  const rows = (
    await db
      .select({ o: schema.orders })
      .from(schema.orders)
      .innerJoin(schema.users, eq(schema.users.id, schema.orders.userId))
      .where(and(gte(schema.orders.placedAt, new Date(now.getTime() - 3 * 3_600_000)), isSandboxed(actor) ? sandboxUser : undefined))
      .orderBy(desc(schema.orders.placedAt))
      .limit(200)
  ).map((r) => r.o);
  return rows
    .filter((o) => o.status !== "CANCELLED" && o.address.city === actor.address.city && !o.handedOverAt)
    .map((o) => {
      const status = statusAt(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now);
      const t = timeline(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now);
      const leave = t.find((s) => s.status === "OUT_FOR_DELIVERY")!.at.getTime();
      const arrive = t.at(-1)!.at.getTime();
      const progress = status === "OUT_FOR_DELIVERY" ? Math.round(((now.getTime() - leave) / Math.max(1, arrive - leave)) * 100) : status === "DELIVERED" ? 100 : 0;
      const r = cat.restaurants.get(o.restaurantId);
      return {
        order_id: o.id,
        status,
        pickup: r ? r.name : o.restaurantId,
        drop_area: `${o.address.locality}, ${o.address.city}`,
        items: o.lines.reduce((n, l) => n + l.quantity, 0),
        minutes_to_delivery: minutesRemaining(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now),
        progress,
        taken_by_you: o.riderId === actor.id,
        taken: o.riderId !== null,
      };
    })
    .filter((d) => d.status === "PREPARING" || d.status === "OUT_FOR_DELIVERY" || d.status === "DELIVERED" || d.status === "ACCEPTED")
    .filter((d) => !d.taken || d.taken_by_you);
}

/** Take a delivery; only one rider gets it. */
export async function takeDelivery(actor: Actor, orderId: string) {
  requireRider(actor);
  const [row] = await db.select({ o: schema.orders, email: schema.users.email }).from(schema.orders).innerJoin(schema.users, eq(schema.users.id, schema.orders.userId)).where(eq(schema.orders.id, orderId));
  const o = row?.o;
  // The demo rider only ever touches sandbox people's orders.
  if (!o || o.address.city !== actor.address.city || o.status === "CANCELLED" || (isSandboxed(actor) && !isSandboxEmail(row.email))) throw new CommerceError("NOT_FOUND", "No such delivery in your city.");
  const taken = await db
    .update(schema.orders)
    .set({ riderId: actor.id })
    .where(and(eq(schema.orders.id, orderId), isNull(schema.orders.riderId)))
    .returning({ id: schema.orders.id });
  if (!taken.length && o.riderId !== actor.id) throw new CommerceError("INVALID_INPUT", "Another rider has taken this one.");
  if (taken.length) await audit({ actorId: actor.id, actorRole: "rider", action: "delivery.take", target: orderId });
  return { taken: true };
}

/** The customer's handover code (made for orders placed before codes existed). */
export async function handoverPin(customer: Actor, orderId: string) {
  const [o] = await db.select({ pin: schema.orders.handoverPin, userId: schema.orders.userId }).from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!o || o.userId !== customer.id) return null;
  if (o.pin) return o.pin;
  const pin = String(randomInt(0, 10_000)).padStart(4, "0");
  await db.update(schema.orders).set({ handoverPin: pin }).where(and(eq(schema.orders.id, orderId), isNull(schema.orders.handoverPin)));
  const [again] = await db.select({ pin: schema.orders.handoverPin }).from(schema.orders).where(eq(schema.orders.id, orderId));
  return again.pin;
}

/** Hand over: the rider who took it enters the customer's code. Five tries an hour per order. */
export async function handOver(actor: Actor, orderId: string, pin: string) {
  requireRider(actor);
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!o || o.riderId !== actor.id) throw new CommerceError("NOT_FOUND", "Take this delivery first.");
  if (o.handedOverAt) return { handed_over: true, at: o.handedOverAt.toISOString() };
  if (!(await rateLimit(`handover:${orderId}`, 5, 3_600_000))) throw new CommerceError("INVALID_INPUT", "Too many wrong codes for this order. Call support.");
  if (!o.handoverPin || pin.trim() !== o.handoverPin) {
    await audit({ actorId: actor.id, actorRole: "rider", action: "delivery.wrong_code", target: orderId });
    throw new CommerceError("INVALID_INPUT", "That code doesn't match. Ask the customer to read it from their order page.");
  }
  const at = new Date();
  await db.update(schema.orders).set({ handedOverAt: at }).where(eq(schema.orders.id, orderId));
  await audit({ actorId: actor.id, actorRole: "rider", action: "delivery.handed_over", target: orderId });
  return { handed_over: true, at: at.toISOString() };
}
