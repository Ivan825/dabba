import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AddButton } from "@/components/add-button";
import { BackInStock } from "@/components/back-in-stock";
import { EmbedSnippet } from "@/components/embed-snippet";
import { StartGroupButton } from "@/components/start-group-button";
import { DishArt, Spice, TiffinCart, VegMark } from "@/components/genie/pieces";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { viewCart } from "@/lib/commerce/cart";
import { getMenu } from "@/lib/commerce/catalogue";

export const metadata = { title: "Menu" };

export default async function Menu({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const { id } = await params;
  if (!actor) redirect(`/login?next=/browse/${id}`);
  const menu = await getMenu(actor, id, { show_unsafe: true }).catch(() => null);
  if (!menu) notFound();
  const cart = await viewCart(actor);
  const r = menu.restaurant;

  return (
    <>
      <SiteNav active="/browse" />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-5 py-8 lg:grid-cols-[1fr_320px]">
        <div>
          <Link href="/browse" className="text-sm font-bold underline">
            ← Back
          </Link>
          <div className="sticker mt-3 bg-haldi p-5">
            <h1 className="display text-4xl font-extrabold">{r.name}</h1>
            <p className="mt-1 font-semibold">
              {r.cuisine} · ★ {r.rating} · {r.distance_km} km · {r.open_hours} {r.is_open ? "" : "· CLOSED"}
            </p>
            <p className="mt-2 text-sm">{r.description}</p>
            {r.data_notice && <p className="mt-2 text-xs font-bold text-chilli">🛡 {r.data_notice}</p>}
            {r.is_open && <StartGroupButton restaurantId={r.restaurant_id} />}
            <EmbedSnippet restaurantId={r.restaurant_id} origin={process.env.APP_URL && !process.env.APP_URL.includes("localhost") ? process.env.APP_URL : "https://dabba-lake.vercel.app"} />
          </div>
          {menu.closed_notice && <p className="sticker mt-4 bg-steel p-3 font-semibold">{menu.closed_notice}</p>}
          <BackInStock restaurantId={r.restaurant_id} soldOut={menu.sold_out_dishes ?? []} />
          <h2 className="display mt-6 text-2xl font-extrabold">Safe for you ({menu.dishes.length})</h2>
          <ul className="mt-3 space-y-2">
            {menu.dishes.map((d) => (
              <li key={d.dish_id} className="sticker flex items-center gap-2 bg-white px-3 py-3 sm:gap-3 sm:px-4">
                <span className="hidden shrink-0 min-[360px]:block">
                  <DishArt name={d.name} />
                </span>
                <VegMark type={d.veg_type} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{d.name}</p>
                  <p className="text-xs text-ink-2">
                    <Spice level={d.spice_level} /> · ★ {d.rating} · {d.eta_minutes} min {d.allergens.length ? `· contains ${d.allergens.join(", ").replaceAll("_", " ")}` : ""}
                  </p>
                </div>
                <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <b className="font-mono">₹{d.price}</b>
                  {r.is_open && <AddButton dishId={d.dish_id} />}
                </span>
              </li>
            ))}
          </ul>
          {menu.unsafe_dishes && menu.unsafe_dishes.length > 0 && (
            <details className="mt-6">
              <summary className="cursor-pointer font-bold">Hidden for you ({menu.unsafe_dishes.length})</summary>
              <ul className="mt-3 space-y-1.5">
                {menu.unsafe_dishes.map((d) => (
                  <li key={d.dish_id} className="flex items-center gap-3 rounded-xl border-2 border-dashed border-ink/40 px-4 py-2 text-sm text-ink-2">
                    <span className="line-through">{d.name}</span>
                    <span className="ml-auto text-xs text-chilli">{d.why_not[0]}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="sticker bg-white p-4">
            <TiffinCart cart={cart.items.length ? cart : null} />
            {cart.items.length > 0 && (
              <Link href="/checkout" className="btn btn-primary mt-4 w-full">
                Checkout →
              </Link>
            )}
          </div>
        </aside>
      </main>
      <SiteFooter />
    </>
  );
}
