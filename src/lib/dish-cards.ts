/**
 * Dish cards for a Genie reply: the top dishes from the last search it ran in that turn, each with
 * the search's own "why this fits" line. Only from a successful search result, so every card is a
 * dish the server already checked against the person's rules.
 */
export type DishCard = { dishId: string; name: string; restaurant: string; price: number; eta: number; rating?: number; why?: string };
type Trace = { name: string; ok?: boolean; result?: unknown };

/**
 * Where the reply names a dish: its full name ("Masala Dosa (Large)") counts before its base name
 * ("masala dosa"). Infinity when the reply doesn't name it.
 */
function mentioned(reply: string, name: string): number {
  const said = reply.toLowerCase();
  const full = said.indexOf(name.toLowerCase());
  if (full >= 0) return full;
  const base = said.indexOf(name.replace(/(\s*\([^)]*\))+\s*$/, "").toLowerCase());
  return base >= 0 ? base + 0.5 : Infinity;
}

/** Every place the reply names a dish: by its full name if it appears at all, else by its base name. */
function mentionsOf(reply: string, name: string): number[] {
  const said = reply.toLowerCase();
  const find = (needle: string) => {
    const out: number[] = [];
    for (let i = said.indexOf(needle); i >= 0; i = said.indexOf(needle, i + 1)) out.push(i);
    return out;
  };
  const full = find(name.toLowerCase());
  return full.length ? full : find(name.replace(/(\s*\([^)]*\))+\s*$/, "").toLowerCase());
}

/** Cards follow the reply: the dishes it names, in the order it names them, then the search's order. */
export function dishCardsFrom(tools: Trace[], max = 3, reply = ""): DishCard[] {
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
    return [...alts].sort((a, b) => mentioned(reply, a.name) - mentioned(reply, b.name) || 0).slice(0, max).map((a) => ({
      dishId: a.dish_id,
      name: a.name,
      restaurant: a.restaurant,
      price: a.price,
      eta: a.eta_minutes,
      why: a.why ?? (a.relaxes && a.relaxes !== "fits" ? `only if you're OK with ${a.relaxes}` : undefined),
    }));
  }
  // One per restaurant, so the cards are real alternatives rather than one menu: the dish the reply
  // names from that restaurant, else its top match.
  const picks: (DishCard & { at: number; order: number })[] = [];
  // When the reply names the restaurant, its dish is the one named nearest to it ("the Idli Sambar
  // from Sweet Corner 85" belongs to Sweet Corner even if Chaat Hub sells one too).
  restaurants.forEach((r, order) => {
    const dishes = r.top_dishes ?? [];
    if (!dishes.length) return;
    const rp = reply.toLowerCase().indexOf(r.name.toLowerCase());
    // The mention nearest the restaurant's name, either side ("Chaat Hub 1: Idli Sambar…" and
    // "Kadai Paneer (Combo) at Chaat House 49"), a little in favour of after it.
    const near = (name: string) => {
      if (rp < 0) return mentioned(reply, name);
      const at = mentionsOf(reply, name);
      return at.length ? Math.min(...at.map((p) => (p >= rp ? p - rp : (rp - p) * 1.2))) : Infinity;
    };
    const d = [...dishes].sort((a, b) => near(a.name) - near(b.name) || mentioned(reply, a.name) - mentioned(reply, b.name) || 0)[0];
    const dishAt = mentioned(reply, d.name);
    picks.push({ dishId: d.dish_id, name: d.name, restaurant: r.name, price: d.price, eta: d.eta_minutes, rating: d.rating, why: d.why, at: rp >= 0 ? Math.min(rp, dishAt) : dishAt, order });
  });
  return picks
    .sort((a, b) => (a.at === b.at ? a.order - b.order : a.at - b.at))
    .slice(0, max)
    .map((p) => ({ dishId: p.dishId, name: p.name, restaurant: p.restaurant, price: p.price, eta: p.eta, rating: p.rating, why: p.why }));
}
