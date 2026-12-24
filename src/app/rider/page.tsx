import { notFound, redirect } from "next/navigation";
import { RiderBoard } from "@/components/rider-board";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { riderDeliveries } from "@/lib/rider";

export const metadata = { title: "Rider", robots: { index: false } };

export default async function Rider() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/rider");
  if (actor.role !== "rider") notFound();
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Deliveries in {actor.address.city}</h1>
        <p className="mt-2 mb-6 text-ink-2">Take one, pick it up, and hand it over with the four-digit code the customer reads from their order page. You see the area, never the street address or name.</p>
        <RiderBoard initial={await riderDeliveries(actor)} />
      </main>
      <SiteFooter />
    </>
  );
}
