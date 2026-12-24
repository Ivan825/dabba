import { dishViolations, normaliseAllergens } from "@/lib/safety";
import { dishView, isOpen, loadCatalogue } from "./catalogue";
import { CommerceError } from "./errors";
import type { Actor } from "./users";

/**
 * "Food for 4 under ₹1,000": for each open restaurant in the person's city, a set of dishes that
 * fit their diet and allergies, one serving per person, within the budget. Higher-rated dishes
 * first, no more than two of the same, filled greedily while leaving enough budget for the rest.
 * The best three restaurants come back; adding one still goes through every cart check.
 */
export type Combo = { restaurant_id: string; restaurant: string; items: { dish_id: string; name: string; price: number; quantity: number }[]; total: number; avg_rating: number; eta_minutes: number };

export async function combosFor(actor: Actor, opts: { people: number; budget: number; cuisine?: string }): Promise<Combo[]> {
  const people = Math.round(opts.people);
  if (!(people >= 1 && people <= 20)) throw new CommerceError("INVALID_INPUT", "Combos are for 1 to 20 people.");
  if (!(opts.budget >= 50 && opts.budget <= 50_000)) throw new CommerceError("INVALID_INPUT", "Give a budget between ₹50 and ₹50,000.");
  const cat = await loadCatalogue();
  const profile = { diet: actor.diet, allergens: normaliseAllergens(actor.allergens) };
  const out: Combo[] = [];
  for (const r of cat.restaurants.values()) {
    if (r.city !== actor.address.city || !isOpen(r)) continue;
    if (opts.cuisine && r.cuisine.toLowerCase() !== opts.cuisine.toLowerCase()) continue;
    const safe = (cat.dishesByRestaurant.get(r.id) ?? []).filter((d) => dishViolations(d, profile).length === 0).sort((a, b) => b.rating - a.rating || a.price - b.price);
    if (!safe.length) continue;
    const cheapest = Math.min(...safe.map((d) => d.price));
    if (cheapest * people > opts.budget) continue;
    const picks = new Map<string, number>();
    let left = opts.budget;
    for (let served = 0; served < people; served++) {
      const after = people - served - 1; // servings still to buy after this one
      const choice = safe.find((d) => (picks.get(d.id) ?? 0) < 2 && d.price + after * cheapest <= left) ?? safe.find((d) => d.price + after * cheapest <= left);
      if (!choice) break;
      picks.set(choice.id, (picks.get(choice.id) ?? 0) + 1);
      left -= choice.price;
    }
    const servings = [...picks.values()].reduce((a, b) => a + b, 0);
    if (servings < people) continue;
    const items = [...picks].map(([id, quantity]) => {
      const d = safe.find((x) => x.id === id)!;
      return { dish_id: d.id, name: d.name, price: d.price, quantity };
    });
    const dishes = items.map((i) => safe.find((x) => x.id === i.dish_id)!);
    out.push({
      restaurant_id: r.id,
      restaurant: r.name,
      items,
      total: opts.budget - left,
      avg_rating: Math.round((items.reduce((s, i, k) => s + dishes[k].rating * i.quantity, 0) / people) * 10) / 10,
      eta_minutes: Math.max(...dishes.map((d) => dishView(d, r, actor.address).eta_minutes)),
    });
  }
  return out.sort((a, b) => b.avg_rating - a.avg_rating || a.total - b.total).slice(0, 3);
}
