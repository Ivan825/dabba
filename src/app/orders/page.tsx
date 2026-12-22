import Link from "next/link";
import { redirect } from "next/navigation";
import { GenieMascot } from "@/components/genie-mascot";
import { OrderTracker } from "@/components/order-tracker";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { listOrders } from "@/lib/commerce/orders";
import { dabbaCode } from "@/lib/dabba-code";

export const metadata = { title: "Your orders" };

export default async function Orders() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/orders");
  const orders = await listOrders(actor, 20);
  const live = orders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status));
  const past = orders.filter((o) => ["DELIVERED", "CANCELLED"].includes(o.status));

  return (
    <>
      <SiteNav active="/orders" />
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Your dabbas</h1>
        {orders.length === 0 && (
          <div className="mt-10 flex flex-col items-center text-center">
            <GenieMascot mood="sleepy" size={200} />
            <p className="mt-4 font-semibold text-ink-2">No orders yet. Genie is getting bored.</p>
            <Link href="/app" className="btn btn-primary mt-4">
              Order something →
            </Link>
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
                  <Link href={`/orders/${o.order_id}`} className="sticker flex flex-wrap items-center gap-3 bg-white px-4 py-3 transition hover:-translate-y-0.5">
                    <span className="rounded-md border-2 border-ink bg-ink px-2 py-0.5 font-mono text-xs font-bold text-lime">{dabbaCode(o)}</span>
                    <span className="font-bold">{o.restaurant.name}</span>
                    <span className="text-sm text-ink-2">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</span>
                    <span className="ml-auto flex items-center gap-2">
                      <span className={`chip ${o.status === "DELIVERED" ? "bg-lime" : "bg-steel"}`}>{o.status.toLowerCase().replaceAll("_", " ")}</span>
                      <b>₹{o.total}</b>
                    </span>
                  </Link>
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
