import { and, eq, gt, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { CommerceError } from "./errors";

/**
 * Dishes a restaurant has run out of. Adding to a cart, previewing and placing read the database
 * directly every time (the final word); search and menus use a copy at most 15 seconds old.
 */
const g = globalThis as unknown as { soldOut?: { at: number; ids: Set<string> } };
const FRESH_MS = 15_000;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

export async function soldOutIds(force = false): Promise<Set<string>> {
  if (!force && g.soldOut && Date.now() - g.soldOut.at < FRESH_MS) return g.soldOut.ids;
  const rows = await db.select({ id: schema.soldOut.dishId }).from(schema.soldOut).where(gt(schema.soldOut.until, new Date()));
  g.soldOut = { at: Date.now(), ids: new Set(rows.map((r) => r.id)) };
  return g.soldOut.ids;
}

/** Throws SOLD_OUT naming the first dish that is sold out right now. */
export async function assertInStock(dishes: { id: string; name: string }[], tx: Tx = db) {
  if (!dishes.length) return;
  const rows = await tx
    .select({ id: schema.soldOut.dishId })
    .from(schema.soldOut)
    .where(and(inArray(schema.soldOut.dishId, dishes.map((d) => d.id)), gt(schema.soldOut.until, new Date())));
  const out = dishes.find((d) => rows.some((r) => r.id === d.id));
  if (out) throw new CommerceError("SOLD_OUT", `${out.name} is sold out right now.`, "Pick another dish, or remove it and preview again.");
}

/** End of today in IST, when a sold-out mark lapses unless given a time. */
export function endOfDayIST(now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  ist.setUTCHours(23, 59, 59, 0);
  return new Date(ist.getTime() - 5.5 * 3_600_000);
}

export async function setSoldOut(restaurantId: string, dishId: string, soldOut: boolean, byUserId: string | null, until = endOfDayIST()) {
  const [d] = await db.select({ id: schema.dishes.id, r: schema.dishes.restaurantId, name: schema.dishes.name }).from(schema.dishes).where(eq(schema.dishes.id, dishId.trim().toUpperCase()));
  if (!d || d.r !== restaurantId) throw new CommerceError("NOT_FOUND", "That dish isn't on your menu.");
  if (soldOut) await db.insert(schema.soldOut).values({ dishId: d.id, restaurantId, until, byUserId }).onConflictDoUpdate({ target: schema.soldOut.dishId, set: { until, byUserId, at: new Date() } });
  else await db.delete(schema.soldOut).where(eq(schema.soldOut.dishId, d.id));
  g.soldOut = undefined;
  return { dish_id: d.id, name: d.name, sold_out: soldOut, ...(soldOut ? { until: until.toISOString() } : {}) };
}
