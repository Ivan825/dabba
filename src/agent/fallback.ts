/**
 * Genie without a model. When the model can't be used (the daily budget is spent, the API is down,
 * no key is configured), Genie still answers in code: a real search on the person's words with all
 * their rules applied, the safest few dishes listed, and the way to order without chat. It never
 * changes the cart and never places anything. The search is handed to `onSearch` so the chat can
 * show it like any search, with dish cards whose Add goes through the cart's usual checks.
 */
import { inr } from "@/lib/money";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import type { Actor } from "@/lib/commerce/users";
import type { PendingConfirmation, SessionLimits } from "@/db/schema";
import { listOrders } from "@/lib/commerce/orders";
import { isAffirmative } from "./gates";

const ORDER = String.raw`(?:order|food|khana|delivery|parcel|rider)`;
/** "where is my order?", "track it", "order kahan hai?", "when will my food arrive?" */
const ASKS_STATUS = new RegExp(
  String.raw`\b(?:where(?:'?s| is| are)?|status|eta|track|kahan|kaha|kidhar|kab)\b.{0,30}\b${ORDER}\b|\b${ORDER}\b.{0,30}\b(?:status|where|eta|kahan|kaha|kidhar|kab|arriv\w*|reach\w*|late)\b|\bwhen\b.{0,30}\b(?:arriv\w*|reach\w*|get here)\b|^\s*(?:please\s+)?track(?:\s+(?:it|that|this))?\W*$`,
  "i",
);
/** "cancel it", "cancel my order", "order cancel kar do" (not "cancel the coriander"). */
const ASKS_CANCEL = /^\W*(?:(?:please|pls|can you|could you|i want to|i'd like to|ok|okay|no|actually|wait)\W+)*cancel(?:\s+(?:it|that|this|(?:my|the|that|this)\s+(?:last\s+)?order|order))?(?:\s+(?:please|pls|now|kar\s*do|karo|kardo))*\W*$|\border\s+(?:ko\s+)?cancel\s+(?:kar\s*do|karo|kardo|karna)\b/i;

const STATUS_WORDS: Record<string, string> = { PLACED: "placed", ACCEPTED: "accepted", PREPARING: "being prepared", OUT_FOR_DELIVERY: "out for delivery", DELIVERED: "delivered", CANCELLED: "cancelled" };

/** Questions about an order already placed, answered from the order itself. It never cancels: that takes the person's tap. */
async function orderAnswer(actor: Actor, userText: string): Promise<string | undefined> {
  const text = userText.slice(0, 300);
  const cancel = ASKS_CANCEL.test(text);
  if (!cancel && !ASKS_STATUS.test(text)) return undefined;
  const [o] = await listOrders(actor, 1);
  if (!o) return "You have no orders yet.";
  const what = `Your latest order, ${o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} from ${o.restaurant.name} (${inr(o.total)}), is ${STATUS_WORDS[o.status] ?? o.status.toLowerCase().replace(/_/g, " ")}`;
  const left = o.minutes_remaining && o.status !== "DELIVERED" ? `, about ${o.minutes_remaining} min to go` : "";
  if (!cancel) return `${what}${left}. Follow it on Orders (/orders/${o.order_id}).`;
  if (o.status === "CANCELLED") return `${what} already.`;
  return o.can_cancel ? `${what}. I can't cancel in basic mode, so nothing has changed: tap Cancel on the order page (/orders/${o.order_id}).` : `${what}, so it can't be cancelled any more.`;
}

export async function basicReply(
  actor: Actor,
  userText: string,
  limits: SessionLimits,
  pending: PendingConfirmation | null,
  why: string,
  onSearch?: (input: Record<string, unknown>, result: unknown) => void,
): Promise<string> {
  const head = `(Basic search: ${why}. Your diet, allergies and limits still apply.)`;
  if (pending && isAffirmative(userText)) {
    return `${head}\nI can't confirm orders in basic mode, but your ₹${pending.total.toLocaleString("en-IN")} preview is still in your cart: review and place it on Checkout (/checkout), where it takes your tap${pending.total > 2000 ? ", twice above ₹2,000" : ""}.`;
  }
  const aboutOrder = await orderAnswer(actor, userText);
  if (aboutOrder) return `(Basic mode: ${why}.)\n${aboutOrder}`;
  // A yes with no preview open is not a dish to search for.
  if (isAffirmative(userText)) return `(Basic mode: ${why}.)\nThere is no preview waiting for a yes, so nothing was ordered. You can review your cart and order on Checkout (/checkout).`;
  const input = {
    query: userText.slice(0, 200),
    ...(limits.avoidAllergens?.length ? { avoid_allergens: limits.avoidAllergens } : {}),
    ...(limits.maxTotal ? { max_price: limits.maxTotal } : {}),
    ...(limits.diet ? { diet: limits.diet as never } : {}),
    ...(limits.maxEtaMinutes ? { max_eta_minutes: limits.maxEtaMinutes } : {}),
    ...(limits.maxSpice != null ? { max_spice: limits.maxSpice } : {}),
    ...(limits.minSpice != null ? { min_spice: limits.minSpice } : {}),
    limit: 3,
  };
  const s = await searchRestaurants(actor, input);
  onSearch?.(input, s);
  const picks = s.restaurants.flatMap((r) => r.top_dishes.slice(0, 1).map((d) => ({ r, d })));
  if (!picks.length) return `${head}\n${s.note}`;
  const lines = picks.map(({ r, d }) => `- **${d.name}** at ${r.name}: ${inr(d.price)}, about ${d.eta_minutes} min, ★${d.rating}`);
  return [head, s.no_dish_matches_query ? s.note : "Here is what fits:", ...lines, "Tap Add on a card below, then place it on Checkout (/checkout), or ask me again in a little while."].join("\n");
}
