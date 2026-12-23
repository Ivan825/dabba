/**
 * Per-assistant limits ("scoped delegation"). A person can let Claude order anything within
 * their rules, but let a coding assistant order only weekday lunches under ₹300. The limits sit
 * on the MCP token (or OAuth app) and are enforced here, in the service layer, on every call
 * made with that token. Browser sessions (the person themselves) are not limited.
 */
import { inr } from "@/lib/money";
import { and, eq, gte, ne, sql } from "drizzle-orm";
import { db, schema, type Db, type Tx } from "@/db";
import { CommerceError } from "./errors";
import { logGuardrail, type Actor } from "./users";

const istHour = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600_000).getUTCHours();
export function describeLimits(a: Actor) {
  const l = a.delegation?.limits;
  if (!l || Object.keys(l).length === 0) return null;
  return {
    assistant: a.delegation!.label,
    ...(l.maxOrderTotal ? { max_order_total: l.maxOrderTotal } : {}),
    ...(l.dailySpend ? { daily_spend: l.dailySpend } : {}),
    ...(l.hours ? { hours_ist: `${l.hours[0]}:00–${l.hours[1]}:00` } : {}),
    ...(l.cuisines?.length ? { cuisines: l.cuisines } : {}),
    ...(l.approveOnWeb ? { approve_on_web: "Every order waits for the person's approval on dabba: place_order returns NEEDS_APPROVAL with a link to send them." } : {}),
  };
}

/** May this assistant order from this cuisine? Checked when adding to the cart. */
export async function checkCuisine(a: Actor, cuisine: string, tool: string) {
  const allowed = a.delegation?.limits.cuisines;
  if (allowed?.length && !allowed.map((c) => c.toLowerCase()).includes(cuisine.toLowerCase())) {
    await logGuardrail(a.id, "DELEGATION_CUISINE", tool, { token: a.delegation!.label, cuisine });
    throw new CommerceError(
      "DELEGATION_LIMIT",
      `${a.delegation!.label} may only order ${allowed.join(", ")}; this is ${cuisine}.`,
      "Pick a restaurant with an allowed cuisine, or the person can change this assistant's limits on the Connect page.",
    );
  }
}

/** May this assistant place an order of this total now? Checked at preview and again at place. */
/**
 * `exec` is the caller's transaction when there is one: a query on a second pooled connection
 * while the transaction holds a lock others are queued on can exhaust the pool (see placeOrder).
 */
export async function checkOrder(a: Actor, total: number, tool: string, now = new Date(), exec: Db | Tx = db) {
  const d = a.delegation;
  if (!d) return;
  const l = d.limits;
  const refuse = async (code: string, message: string) => {
    await logGuardrail(a.id, code, tool, { token: d.label, total });
    throw new CommerceError("DELEGATION_LIMIT", message, "The person can raise this assistant's limits on the Connect page, or order in the Twiggy app.");
  };
  if (l.maxOrderTotal && total > l.maxOrderTotal) {
    await refuse("DELEGATION_ORDER_CAP", `${d.label} may spend at most ${inr(l.maxOrderTotal)} per order; this one is ${inr(total)}.`);
  }
  if (l.hours) {
    const [from, to] = l.hours;
    const h = istHour(now);
    const inside = from <= to ? h >= from && h < to : h >= from || h < to;
    if (!inside) await refuse("DELEGATION_HOURS", `${d.label} may only place orders between ${from}:00 and ${to}:00 IST.`);
  }
  if (l.dailySpend) {
    const [{ spent }] = await exec
      .select({ spent: sql<number>`coalesce(sum(${schema.orders.total}), 0)::int` })
      .from(schema.orders)
      // A rolling 24 hours, not since midnight: otherwise an assistant could spend the whole
      // limit at 23:59 and again at 00:01.
      .where(and(eq(schema.orders.viaTokenId, d.tokenId), gte(schema.orders.placedAt, new Date(now.getTime() - 24 * 3600_000)), ne(schema.orders.status, "CANCELLED")));
    if (spent + total > l.dailySpend) {
      await refuse("DELEGATION_DAILY", `${d.label} has spent ${inr(spent)} in the last 24 hours; ${inr(total)} more would pass its ${inr(l.dailySpend)} limit per 24 hours.`);
    }
  }
}
