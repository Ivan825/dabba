/**
 * Genie without a model. When the model can't be used (the daily budget is spent, the API is down,
 * no key is configured), Genie still answers in code: a real search on the person's words with all
 * their rules applied, the safest few dishes listed, and the way to order without chat. It never
 * changes the cart and never places anything.
 */
import { inr } from "@/lib/money";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import type { Actor } from "@/lib/commerce/users";
import type { PendingConfirmation, SessionLimits } from "@/db/schema";
import { isAffirmative } from "./gates";

export async function basicReply(actor: Actor, userText: string, limits: SessionLimits, pending: PendingConfirmation | null, why: string): Promise<string> {
  const head = `(Basic search: ${why}. Your diet, allergies and limits still apply.)`;
  if (pending && isAffirmative(userText)) {
    return `${head}\nI can't confirm orders in basic mode, but your ₹${pending.total.toLocaleString("en-IN")} preview is still in your cart: review and place it on Checkout (/checkout), where it takes your tap${pending.total > 2000 ? ", twice above ₹2,000" : ""}.`;
  }
  const s = await searchRestaurants(actor, {
    query: userText.slice(0, 200),
    ...(limits.avoidAllergens?.length ? { avoid_allergens: limits.avoidAllergens } : {}),
    ...(limits.maxTotal ? { max_price: limits.maxTotal } : {}),
    ...(limits.diet ? { diet: limits.diet as never } : {}),
    ...(limits.maxEtaMinutes ? { max_eta_minutes: limits.maxEtaMinutes } : {}),
    ...(limits.maxSpice != null ? { max_spice: limits.maxSpice } : {}),
    ...(limits.minSpice != null ? { min_spice: limits.minSpice } : {}),
    limit: 3,
  });
  const picks = s.restaurants.flatMap((r) => r.top_dishes.slice(0, 1).map((d) => ({ r, d })));
  if (!picks.length) return `${head}\n${s.note}`;
  const lines = picks.map(({ r, d }) => `- **${d.name}** at ${r.name}: ${inr(d.price)}, about ${d.eta_minutes} min, ★${d.rating}`);
  return [head, s.no_dish_matches_query ? s.note : "Here is what fits:", ...lines, "Add one from Browse (/browse) and check out there, or ask me again in a little while."].join("\n");
}
