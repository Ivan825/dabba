/**
 * Learning from feedback. After delivery the person can say the food was too hot, just right
 * or too mild; that moves their spice comfort, which Genie uses to suggest dishes. Preferences
 * only guide suggestions. They never relax a rule (diet, allergens, limits are untouched).
 */
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Preferences } from "@/db/schema";
import { getDish } from "./catalogue";
import { CommerceError } from "./errors";
import type { Actor } from "./users";

export type SpiceVerdict = "too_hot" | "just_right" | "too_mild";

/** The new comfort level from one verdict on an order whose hottest dish had spice `level`. */
export function nextSpiceComfort(current: number | undefined, level: number, verdict: SpiceVerdict): number {
  const target = verdict === "too_hot" ? level - 1 : verdict === "too_mild" ? level + 1 : level;
  const clamped = Math.max(1, Math.min(5, target));
  // Move towards the new evidence, but let one rating not erase several: average with the old value.
  return current == null ? clamped : Math.max(1, Math.min(5, Math.round((current + clamped) / 2)));
}

export async function rateSpice(actor: Actor, orderId: string, verdict: SpiceVerdict) {
  const [o] = await db.select().from(schema.orders).where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, actor.id))).limit(1);
  if (!o) throw new CommerceError("NOT_FOUND", `No order ${orderId} on this account.`);
  const levels = await Promise.all(o.lines.map(async (l) => (await getDish(l.dishId)).spiceLevel));
  const hottest = Math.max(...levels);
  const [u] = await db.select({ preferences: schema.users.preferences }).from(schema.users).where(eq(schema.users.id, actor.id));
  const prefs: Preferences = u?.preferences ?? {};
  const updated: Preferences = { spiceComfort: nextSpiceComfort(prefs.spiceComfort, hottest, verdict), spiceRatings: (prefs.spiceRatings ?? 0) + 1 };
  await db.update(schema.users).set({ preferences: updated }).where(eq(schema.users.id, actor.id));
  await db.update(schema.orders).set({ spiceRating: verdict }).where(eq(schema.orders.id, o.id));
  return { order_id: o.id, hottest_spice: hottest, verdict, spice_comfort: updated.spiceComfort, ratings: updated.spiceRatings };
}

/**
 * "Forget what Genie learned": clears the learned spice comfort. Past orders and their ratings
 * stay (they are the person's records), but nothing learned from them is used any more until
 * they rate again. Only the person can do this; an assistant token can't.
 */
export async function forgetPreferences(actor: Actor) {
  if (actor.delegation) throw new CommerceError("DELEGATION_LIMIT", "An assistant can't change what Genie has learned. Do it on the Profile page.");
  // Forgets what was learned from ratings; dislikes the person typed themselves stay.
  await db.update(schema.users).set({ preferences: actor.preferences.dislikes?.length ? { dislikes: actor.preferences.dislikes } : {} }).where(eq(schema.users.id, actor.id));
  return { forgotten: true };
}

/** Foods the person would rather not have: ranked last in search, never hidden. At most 20, each a word or two. */
export async function setDislikes(actor: Actor, words: unknown) {
  if (actor.delegation) throw new CommerceError("DELEGATION_LIMIT", "An assistant can't change your dislikes. Do it on the Profile page.");
  const list = [...new Set((Array.isArray(words) ? words : []).map((w) => String(w).toLowerCase().trim().replace(/[^a-z\s-]/g, "").slice(0, 30)).filter((w) => w.length >= 3))].slice(0, 20);
  await db.update(schema.users).set({ preferences: { ...actor.preferences, dislikes: list } }).where(eq(schema.users.id, actor.id));
  return { dislikes: list };
}
