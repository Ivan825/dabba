import Link from "next/link";
import { SavedCarts } from "@/components/saved-carts";
import { listSavedCarts } from "@/lib/commerce/saved-carts";
import { redirect } from "next/navigation";
import { GenieMascot } from "@/components/genie-mascot";
import { OrderAgain } from "@/components/order-again";
import { OrderTracker } from "@/components/order-tracker";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { waitingApprovals } from "@/lib/commerce/approvals";
import { listOrders } from "@/lib/commerce/orders";
import { dabbaCode } from "@/lib/dabba-code";

export const metadata = { title: "Your orders" };

export default async function Orders() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/orders");
  const [orders, waiting, saved] = await Promise.all([listOrders(actor, 20), waitingApprovals(actor), listSavedCarts(actor)]);
  const live = orders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status));
  const past = orders.filter((o) => ["DELIVERED", "CANCELLED"].includes(o.status));

  return (
    <>
      <SiteNav active="/orders" />
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Your dabbas</h1>
        <section className="mt-6">
          <h2 className="display text-2xl font-extrabold">Saved for later</h2>
          <div className="mt-3">
            <SavedCarts initial={saved} />
          </div>
        </section>
        {waiting.length > 0 && (
          <section id="waiting" className="mt-6 sticker bg-haldi/40 p-5">
            <h2 className="display text-2xl font-extrabold">Waiting for your OK</h2>
            <p className="mt-1 text-sm text-ink-2">An assistant previewed these and can&apos;t place them until you approve here. Nothing happens if you ignore them; each preview expires on its own.</p>
            <ul className="mt-3 space-y-2">
              {waiting.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ink bg-white px-4 py-3">
                  <span>
                    <b>{w.assistant}</b> · {w.restaurant} · <b>₹{w.total.toLocaleString("en-IN")}</b>
                    <span className="block text-xs text-muted">
                      expires {w.expiresAt.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST
                    </span>
                  </span>
                  <Link href={`/approve/${w.id}`} className="btn btn-primary btn-sm">
                    Review →
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {orders.length === 0 && (
          <div className="mt-10 flex flex-col items-center text-center">
            <GenieMascot mood="sleepy" size={200} />
            <p className="mt-4 font-semibold text-ink-2">No orders yet. Genie is getting bored.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href="/app" className="btn btn-primary">
                Order something →
              </Link>
              <Link href="/play" className="btn btn-ghost">
                Or play a dabbawala game
              </Link>
            </div>
          </div>
        )}
        {live.length > 0 && (
          <section className="mt-8 space-y-4">
            <h2 className="display text-2xl font-extrabold">On the way</h2>
            {live.map((o) => (
              <OrderTracker key={o.order_id} initial={o} />
            ))}
          </section>
        )}
        {past.length > 0 && (
          <section className="mt-10">
            <h2 className="display text-2xl font-extrabold">Earlier</h2>
            <ul className="mt-4 space-y-3">
              {past.map((o) => (
                <li key={o.order_id}>
                  <div className="flex items-stretch gap-2">
                  <Link href={`/orders/${o.order_id}`} className="sticker flex flex-1 flex-wrap items-center gap-3 bg-white px-4 py-3 transition hover:-translate-y-0.5">
                    <span className="rounded-md border-2 border-ink bg-ink px-2 py-0.5 font-mono text-xs font-bold text-lime">{dabbaCode(o)}</span>
                    <span className="font-bold">{o.restaurant.name}</span>
                    <span className="text-sm text-ink-2">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</span>
                    <span className="ml-auto flex items-center gap-2">
                      <span className={`chip ${o.status === "DELIVERED" ? "bg-lime" : "bg-steel"}`}>{o.status.toLowerCase().replaceAll("_", " ")}</span>
                      <b>₹{o.total}</b>
                    </span>
                  </Link>
                  <span className="flex flex-col items-center justify-center gap-1">
                    <OrderAgain orderId={o.order_id} />
                    <Link href={`/meals?from=${o.order_id}`} className="text-xs font-semibold underline">
                      Repeat weekly
                    </Link>
                  </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
