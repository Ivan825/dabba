import { and, eq, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { CommerceError } from "./errors";

/**
 * Promo codes, checked by the server at preview and again when placing. A code is a discount on
 * the food (subtotal); the total, the budget checks and the signed checkout all use the price
 * after it. Each code works once per person; first-order codes only before any placed order.
 */
type Promo = { label: string; minSubtotal: number; flat?: number; percent?: number; maxOff?: number; firstOrderOnly?: boolean };

export const PROMOS: Record<string, Promo> = {
  FIRSTDABBA: { label: "20% off your first dabba (up to ₹100)", minSubtotal: 199, percent: 20, maxOff: 100, firstOrderOnly: true },
  DABBA50: { label: "₹50 off orders of ₹400 or more", minSubtotal: 400, flat: 50 },
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

export async function applyPromo(userId: string, rawCode: string, subtotal: number, tx: Tx = db) {
  const code = rawCode.trim().toUpperCase();
  const p = PROMOS[code];
  if (!p) throw new CommerceError("INVALID_INPUT", `"${rawCode.trim()}" isn't a promo code we know.`);
  if (subtotal < p.minSubtotal) throw new CommerceError("INVALID_INPUT", `${code} needs food worth ₹${p.minSubtotal} or more; this is ₹${subtotal}.`);
  const placed = and(eq(schema.orders.userId, userId), ne(schema.orders.status, "CANCELLED"));
  if (p.firstOrderOnly) {
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.orders).where(placed);
    if (n > 0) throw new CommerceError("INVALID_INPUT", `${code} is for a first order only.`);
  }
  const [{ used }] = await tx.select({ used: sql<number>`count(*)::int` }).from(schema.orders).where(and(placed, eq(schema.orders.promoCode, code)));
  if (used > 0) throw new CommerceError("INVALID_INPUT", `You've already used ${code}.`);
  const discount = p.flat ?? Math.min(p.maxOff ?? Infinity, Math.floor((subtotal * (p.percent ?? 0)) / 100));
  return { code, label: p.label, discount: Math.min(discount, subtotal) };
}
