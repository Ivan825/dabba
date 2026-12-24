import { notFound } from "next/navigation";
import { DishArt, VegMark } from "@/components/genie/pieces";
import { getMenu } from "@/lib/commerce/catalogue";
import { defaultAddress, type City } from "@/lib/geo";
import { getRestaurant } from "@/lib/commerce/catalogue";

export const metadata = { title: "Menu on dabba", robots: { index: false } };

/**
 * A restaurant's live menu for its own website, in an iframe. Public and read-only: every dish,
 * with veg mark, allergens and price. Ordering happens on dabba, where the person's own diet and
 * allergies filter the menu, so this card never claims a dish is safe for anyone.
 */
export default async function EmbedMenu({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getRestaurant(id).catch(() => null);
  if (!r) notFound();
  const viewer = { diet: "nonveg" as const, allergens: [], address: defaultAddress(r.city as City) };
  const menu = await getMenu(viewer, id).catch(() => null);
  if (!menu) notFound();
  const origin = process.env.APP_URL ?? "https://dabba-lake.vercel.app";
  return (
    <main className="min-h-dvh bg-paper p-3 text-ink">
      <header className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border-[2.5px] border-ink bg-haldi px-3 py-2">
        <h1 className="display text-xl font-extrabold">{menu.restaurant.name}</h1>
        <span className="text-xs font-semibold">
          {menu.restaurant.cuisine} · ★ {menu.restaurant.rating} · {menu.restaurant.is_open ? "Open now" : "Closed now"}
        </span>
      </header>
      <ul className="mt-3 divide-y-2 divide-dashed divide-ink/20 rounded-xl border-[2.5px] border-ink bg-white">
        {menu.dishes.map((d) => (
          <li key={d.dish_id} className="flex items-center gap-3 px-3 py-2">
            <DishArt name={d.name} size={30} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-bold">
                <VegMark type={d.veg_type} /> {d.name}
              </span>
              <span className="block text-xs text-ink-2">{d.allergens.length ? `Contains ${d.allergens.join(", ")}` : "No listed allergens"}</span>
            </span>
            <span className="font-mono font-bold">₹{d.price}</span>
          </li>
        ))}
      </ul>
      <a href={`${origin}/browse/${id}`} target="_blank" rel="noopener" className="btn btn-primary mt-3 w-full">
        Order on dabba →
      </a>
      <p className="mt-2 text-center text-[11px] text-muted">On dabba the menu shows only what fits your diet and allergies, and any AI assistant can order it for you.</p>
    </main>
  );
}
