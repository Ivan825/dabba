import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BillSplit } from "@/components/bill-split";
import { OrderTracker } from "@/components/order-tracker";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce/orders";
import { handoverPin } from "@/lib/rider";

export const metadata = { title: "Track order" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const { id } = await params;
  if (!actor) redirect(`/login?next=/orders/${id}`);
  const order = await trackOrder(actor, id).catch(() => null);
  if (!order) notFound();
  const pin = order.status === "CANCELLED" ? null : await handoverPin(actor, order.order_id);
  return (
    <>
      <SiteNav active="/orders" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <Link href="/orders" className="text-sm font-bold underline">
          ← All orders
        </Link>
        <h1 className="display mt-3 text-4xl font-extrabold">Order {order.order_id}</h1>
        <p className="mt-1 text-ink-2">Placed {new Date(order.placed_at).toLocaleString("en-IN")}</p>
        <div className="mt-6">
          {pin && (
            <p className="sticker mb-4 bg-lime/60 px-4 py-3 text-sm font-semibold">
              Handover code <b className="ml-1 font-mono text-xl tracking-[0.3em]">{pin}</b>
              <span className="block text-xs font-normal">Read it to your rider at the door; they enter it to hand over. Don&apos;t share it before then.</span>
            </p>
          )}
          <OrderTracker initial={order} />
          <BillSplit total={order.total} />
          <a href={`/help?order=${order.order_id}`} className="mt-4 inline-block text-sm font-bold underline">
            Get help with this order
          </a>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
