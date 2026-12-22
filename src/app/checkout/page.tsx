import { redirect } from "next/navigation";
import { Checkout } from "@/components/checkout";
import { TiffinCart } from "@/components/genie/pieces";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { viewCart } from "@/lib/commerce/cart";

export const metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/checkout");
  const cart = await viewCart(actor);
  if (!cart.items.length) redirect("/browse");
  return (
    <>
      <SiteNav />
      <main className="mx-auto grid w-full max-w-4xl flex-1 gap-6 px-5 py-10 md:grid-cols-2">
        <div className="sticker bg-white p-5">
          <TiffinCart cart={cart} />
        </div>
        <div>
          <h1 className="display text-4xl font-extrabold">Checkout</h1>
          <p className="mt-1 mb-5 text-ink-2">Delivering to {actor.address.line}. You&apos;ll see the exact total before anything is placed.</p>
          <Checkout />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
