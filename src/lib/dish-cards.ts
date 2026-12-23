/**
 * Dish cards for a Genie reply: the top dishes from the last search it ran in that turn, each with
 * the search's own "why this fits" line. Only from a successful search result, so every card is a
 * dish the server already checked against the person's rules.
 */
export type DishCard = { dishId: string; name: string; restaurant: string; price: number; eta: number; rating?: number; why?: string };
type Trace = { name: string; ok?: boolean; result?: unknown };

export function dishCardsFrom(tools: Trace[], max = 3): DishCard[] {
  const search = [...tools].reverse().find((t) => t.name === "search_restaurants" && t.ok);
  type Alt = { dish_id: string; name: string; restaurant: string; price: number; eta_minutes: number; why?: string; relaxes?: string };
  const result = search?.result as
    | { restaurants?: { name: string; top_dishes?: { dish_id: string; name: string; price: number; eta_minutes: number; rating?: number; why?: string }[] }[]; safe_instead?: Alt[]; closest_if_you_relax?: Alt[] }
    | undefined;
  const restaurants = result?.restaurants ?? [];
  // Nothing matched: show what the search offered instead (dishes that fit the person's rules,
  // or the closest ones if they relax a price or time limit, which the card says).
  if (restaurants.length === 0) {
    const alts = result?.safe_instead?.length ? result.safe_instead : (result?.closest_if_you_relax ?? []);
    return alts.slice(0, max).map((a) => ({
      dishId: a.dish_id,
      name: a.name,
      restaurant: a.restaurant,
      price: a.price,
      eta: a.eta_minutes,
      why: a.why ?? (a.relaxes && a.relaxes !== "fits" ? `only if you're OK with ${a.relaxes}` : undefined),
    }));
  }
  const cards: DishCard[] = [];
  // One per restaurant first, so the cards are real alternatives rather than one menu.
  for (const r of restaurants) {
    const d = r.top_dishes?.[0];
    if (d) cards.push({ dishId: d.dish_id, name: d.name, restaurant: r.name, price: d.price, eta: d.eta_minutes, rating: d.rating, why: d.why });
    if (cards.length >= max) break;
  }
  return cards;
}
