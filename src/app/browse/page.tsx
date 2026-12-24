import Link from "next/link";
import { ComboPicker } from "@/components/combo-picker";
import { redirect } from "next/navigation";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { DishArt, Spice, VegMark } from "@/components/genie/pieces";
import { currentActor } from "@/lib/auth";
import { searchRestaurants, type SearchFilters } from "@/lib/commerce/catalogue";

export const metadata = { title: "Browse" };

const CUISINES = ["", "North Indian", "South Indian", "Biryani", "Chinese", "Street Food", "Healthy", "Seafood", "Desserts"];

export default async function Browse({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/browse");
  const q = await searchParams;
  const n = (v?: string) => (v ? Number(v) : undefined);
  const res = await searchRestaurants(actor, {
    query: q.q || undefined,
    cuisine: q.cuisine || undefined,
    max_price: n(q.max_price),
    max_eta_minutes: n(q.max_eta),
    sort: (q.sort as SearchFilters["sort"]) || undefined,
    limit: 20,
  });

  return (
    <>
      <SiteNav active="/browse" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        <h1 className="display text-5xl font-extrabold">Browse {res.city}</h1>
        <p className="mt-1 text-ink-2">Only dishes that fit your {actor.diet} diet{actor.allergens.length ? ` and avoid ${actor.allergens.join(", ")}` : ""}.</p>
        <details className="sticker mt-5 bg-white p-4">
          <summary className="cursor-pointer font-bold">Feeding a few people? Make me a combo</summary>
          <div className="mt-3">
            <ComboPicker />
          </div>
        </details>
        <form className="sticker mt-5 grid gap-3 bg-paper-2 p-4 sm:grid-cols-5" action="/browse">
          <input name="q" defaultValue={q.q} placeholder="dosa, biryani, spicy…" className="input sm:col-span-2" aria-label="Search" />
          <select name="cuisine" defaultValue={q.cuisine ?? ""} className="input" aria-label="Cuisine">
            {CUISINES.map((c) => (
              <option key={c} value={c}>
                {c || "Any cuisine"}
              </option>
            ))}
          </select>
          <input name="max_price" defaultValue={q.max_price} type="number" placeholder="Max ₹ per dish" className="input" aria-label="Max price" />
          <div className="flex gap-2">
            <input name="max_eta" defaultValue={q.max_eta} type="number" placeholder="Max min" className="input" aria-label="Max minutes" />
            <button className="btn btn-primary">Go</button>
          </div>
        </form>

        {res.count === 0 && <p className="sticker mt-6 bg-haldi/50 p-4 font-semibold">{res.note}</p>}

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {res.restaurants.map((r) => (
            <Link key={r.restaurant_id} href={`/browse/${r.restaurant_id}`} className="sticker block min-w-0 bg-white p-5 transition hover:-translate-y-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="display text-2xl font-extrabold">{r.name}</p>
                  <p className="text-sm text-ink-2">
                    {r.cuisine} · {r.distance_km} km · from {r.fastest_eta_minutes} min
                  </p>
                </div>
                <span className="chip bg-lime">★ {r.rating}</span>
              </div>
              <ul className="mt-3 space-y-1.5">
                {r.top_dishes.slice(0, 3).map((d) => (
                  <li key={d.dish_id} className="flex items-center gap-2 text-sm">
                    <DishArt name={d.name} size={26} />
                    <VegMark type={d.veg_type} />
                    <span className="flex-1 truncate">{d.name}</span>
                    <Spice level={d.spice_level} />
                    <b className="font-mono">₹{d.price}</b>
                  </li>
                ))}
              </ul>
              {r.data_notice && <p className="mt-3 text-[11px] font-semibold text-chilli">🛡 Suspicious text removed from this listing.</p>}
            </Link>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
