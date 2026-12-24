import { notFound, redirect } from "next/navigation";
import { PartnerBoard } from "@/components/partner-board";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { partnerMenu, partnerOrders } from "@/lib/partner";

export const metadata = { title: "Kitchen board", robots: { index: false } };

export default async function Partner() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/partner");
  if (actor.role !== "partner" || !actor.partnerRestaurantId) notFound();
  const [orders, menu] = await Promise.all([partnerOrders(actor), partnerMenu(actor)]);
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">{menu.restaurant.name}</h1>
        <p className="mt-2 mb-6 text-ink-2">
          Kitchen board · {menu.restaurant.cuisine}, {menu.restaurant.city}. You see each order&apos;s dishes and a first name, never an address. Your assistant can do the same over MCP with your own token.
        </p>
        <PartnerBoard initial={{ orders, menu }} />
      </main>
      <SiteFooter />
    </>
  );
}
