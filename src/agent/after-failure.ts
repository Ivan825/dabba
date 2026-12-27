/**
 * When the model fails after tools have already run, the person must not be left with "try again"
 * beside an order that went through. Code writes the reply from what the tools actually did:
 * an order placed or cancelled, a preview waiting for a yes, or what is in the cart. Only facts
 * from tool results; nothing is invented, and nothing is placed here.
 */
type Call = { name: string; ok: boolean; result: unknown };
type R = Record<string, unknown>;
const items = (r: R) => ((r.items as { name: string; quantity: number }[]) ?? []).map((i) => `${i.quantity}× ${i.name}`).join(", ");
const rs = (n: unknown) => `₹${Number(n).toLocaleString("en-IN")}`;

export function replyFromTools(calls: Call[]): string {
  const last = (name: string) => [...calls].reverse().find((c) => c.name === name && c.ok)?.result as R | undefined;
  const note = "(Genie's model stopped responding, so this was written from what actually happened.)";
  const placed = last("place_order");
  if (placed?.order_id) {
    const restaurant = (placed.restaurant as { name?: string } | undefined)?.name;
    return `Your order ${placed.order_id} is placed${restaurant ? ` with ${restaurant}` : ""}: ${items(placed)}, ${rs(placed.total)}, arriving in about ${placed.eta_minutes} minutes. You can track or cancel it on Orders. ${note}`;
  }
  const cancelled = last("cancel_order");
  if (cancelled?.order_id) return `Order ${cancelled.order_id} is cancelled. ${note}`;
  const preview = last("preview_order");
  if (preview?.confirmation_id) return `Your order is previewed: ${items(preview)}, ${rs(preview.total)}. Nothing is placed yet; say yes to place it, or tell me what to change. ${note}`;
  const cart = last("add_to_cart");
  if (cart && (cart.items as unknown[] | undefined)?.length) return `In your cart: ${items(cart)}, ${rs(cart.total)}. Nothing is ordered yet. ${note}`;
  const tracked = last("track_order");
  if (tracked?.order_id && tracked.status) {
    const restaurant = (tracked.restaurant as { name?: string } | undefined)?.name;
    const left = Number(tracked.minutes_remaining) > 0 ? `, about ${tracked.minutes_remaining} min to go` : "";
    return `Order ${tracked.order_id}${restaurant ? ` from ${restaurant}` : ""} (${items(tracked)}, ${rs(tracked.total)}) is ${String(tracked.status).toLowerCase().replace(/_/g, " ")}${left}. ${note}`;
  }
  return "";
}

const READ_ONLY = new Set(["search_restaurants", "get_menu", "view_cart", "track_order"]);
/** True when nothing the tools did this turn changed anything, so a code-only answer leaves nothing out. */
export const onlyLooked = (calls: readonly Pick<Call, "name" | "ok">[]) => calls.every((c) => !c.ok || READ_ONLY.has(c.name));
