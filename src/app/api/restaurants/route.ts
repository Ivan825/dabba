import { withActor } from "@/lib/api";
import { searchRestaurants, type SearchFilters } from "@/lib/commerce/catalogue";
import { json } from "@/lib/http";
import { normaliseDiet } from "@/lib/safety";

const num = (v: string | null) => (v == null || v === "" ? undefined : Number(v));

/** GET /api/restaurants?query=&cuisine=&max_price=&max_eta_minutes=&min_rating=&min_spice=&max_spice=&veg_only=&sort= */
export const GET = withActor(async (req, actor) => {
  const q = new URL(req.url).searchParams;
  const filters: SearchFilters = {
    query: q.get("query") ?? q.get("q") ?? undefined,
    cuisine: q.get("cuisine") ?? undefined,
    city: q.get("city") ?? undefined,
    diet: normaliseDiet(q.get("diet")) ?? undefined,
    veg_only: q.get("veg_only") === "true" || undefined,
    avoid_allergens: q.getAll("avoid_allergens").slice(0, 20).flatMap((s) => s.slice(0, 2000).split(",")).filter(Boolean).slice(0, 20),
    max_price: num(q.get("max_price")),
    min_rating: num(q.get("min_rating")),
    max_eta_minutes: num(q.get("max_eta_minutes")),
    min_spice: num(q.get("min_spice")),
    max_spice: num(q.get("max_spice")),
    include_closed: q.get("include_closed") === "true" || undefined,
    sort: (q.get("sort") as SearchFilters["sort"]) ?? undefined,
    limit: num(q.get("limit")),
  };
  return json(await searchRestaurants(actor, filters));
});
