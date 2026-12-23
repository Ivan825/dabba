/**
 * The starter prompts on an empty Genie chat, chosen per person: each candidate is tried as a real
 * search with their diet, allergies and city, and only ones that find something are offered. A
 * "Jain thali" suggestion that finds nothing in someone's city is worse than no suggestion.
 */
import { searchRestaurants, type SearchFilters } from "@/lib/commerce/catalogue";
import type { Actor } from "@/lib/commerce/users";

const CANDIDATES: { text: string; try: SearchFilters }[] = [
  { text: "Something spicy under ₹300 that arrives in 30 minutes", try: { query: "spicy", max_price: 300, max_eta_minutes: 30 } },
  { text: "Kuch halka sa lunch, under ₹250", try: { query: "healthy", max_price: 250 } },
  { text: "Jain thali for 2, no gluten", try: { query: "thali", diet: "jain", avoid_allergens: ["gluten"] } },
  { text: "Best dessert near me", try: { query: "dessert" } },
  { text: "A masala dosa under ₹200", try: { query: "dosa", max_price: 200 } },
  { text: "Biryani for dinner, best rated", try: { query: "biryani" } },
  { text: "Paneer, not too spicy", try: { query: "paneer", max_spice: 3 } },
  { text: "Noodles that arrive in 30 minutes", try: { query: "noodles", max_eta_minutes: 30 } },
];

export async function starterPrompts(actor: Actor, usualRestaurant?: string, max = 5): Promise<string[]> {
  const found = await Promise.all(
    CANDIDATES.map(async (c) => {
      try {
        const s = await searchRestaurants(actor, { ...c.try, limit: 1 });
        return s.restaurants.length > 0 && !s.no_dish_matches_query ? c.text : null;
      } catch {
        return null;
      }
    }),
  );
  return [...(usualRestaurant ? [`My usual from ${usualRestaurant}`] : []), ...found.filter((x): x is string => !!x)].slice(0, max);
}
