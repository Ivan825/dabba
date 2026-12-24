import { and, eq, ne } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { db, schema } from "@/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { CommerceError } from "@/lib/commerce/errors";
import type { Actor } from "@/lib/commerce/users";
import { weakPassword } from "@/lib/password-policy";

const GUEST = /@guest\.twiggy\.test$/;
export const isGuest = (email: string) => GUEST.test(email);

/**
 * Turn a guest into a real account in place: same user id, so their orders, chats, saved dabbas
 * and addresses stay, and the 3-day guest cleanup no longer applies.
 */
export async function keepGuest(actor: Actor, input: { name?: string; email?: string; password?: string }) {
  if (actor.delegation) throw new CommerceError("DELEGATION_LIMIT", "Only the person can do this.");
  const [u] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, actor.id));
  if (!isGuest(u.email)) throw new CommerceError("INVALID_INPUT", "This is already a full account.");
  const email = (input.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120 || /\.twiggy\.test$/.test(email)) throw new CommerceError("INVALID_INPUT", "Give a real email address.");
  const weak = weakPassword(input.password ?? "", email);
  if (weak) throw new CommerceError("INVALID_INPUT", weak);
  const taken = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.email, email), ne(schema.users.id, actor.id)));
  if (taken.length) throw new CommerceError("INVALID_INPUT", "That email already has an account. Sign in to it instead.");
  await db
    .update(schema.users)
    .set({ email, name: (input.name ?? "").trim().slice(0, 60) || "Friend", passwordHash: await hashPassword(input.password!), isEval: false })
    .where(eq(schema.users.id, actor.id));
  await audit({ actorId: actor.id, actorRole: "customer", action: "account.guest_kept", target: actor.id });
  return { kept: true, email };
}

/** Change password: the current one is required. */
export async function changePassword(actor: Actor, current: string, next: string, keepSessionHash?: string) {
  if (actor.delegation) throw new CommerceError("DELEGATION_LIMIT", "Only the person can do this.");
  const [u] = await db.select({ email: schema.users.email, hash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, actor.id));
  if (u.email.endsWith("@twiggy.test")) throw new CommerceError("INVALID_INPUT", "The shared demo accounts keep their password.");
  if (!(await verifyPassword(current, u.hash ?? null))) throw new CommerceError("INVALID_INPUT", "The current password isn't right.");
  const weak = weakPassword(next, u.email);
  if (weak) throw new CommerceError("INVALID_INPUT", weak);
  await db.update(schema.users).set({ passwordHash: await hashPassword(next) }).where(eq(schema.users.id, actor.id));
  // Every other signed-in device is signed out; this one stays.
  await db.delete(schema.sessions).where(keepSessionHash ? and(eq(schema.sessions.userId, actor.id), ne(schema.sessions.tokenHash, keepSessionHash)) : eq(schema.sessions.userId, actor.id));
  await audit({ actorId: actor.id, actorRole: "customer", action: "account.password_change", target: actor.id, detail: { other_sessions_ended: true } });
  return { changed: true, other_devices_signed_out: true };
}

const cell = (v: unknown) => {
  const s = String(v ?? "");
  // Quote, double quotes, and defuse spreadsheet formulas.
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** The person's orders as CSV (opens in any spreadsheet). */
export async function ordersCsv(actor: Actor) {
  const rows = await db
    .select({ o: schema.orders, r: schema.restaurants.name })
    .from(schema.orders)
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.orders.restaurantId))
    .where(eq(schema.orders.userId, actor.id))
    .orderBy(schema.orders.placedAt);
  const head = ["order_id", "placed_at", "restaurant", "items", "total_inr", "gst_included_inr", "payment", "status", "deliver_to"];
  const lines = rows.map(({ o, r }) =>
    [o.id, o.placedAt.toISOString(), r, o.lines.map((l) => `${l.quantity}x ${l.name}`).join("; "), o.total, Math.round(((o.total - o.deliveryFee) * 0.05) / 1.05), o.paymentMethod, o.status, o.address.line].map(cell).join(","),
  );
  return [head.join(","), ...lines].join("\r\n") + "\r\n";
}
