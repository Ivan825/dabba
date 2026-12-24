import { redirect } from "next/navigation";
import { HelpDesk } from "@/components/help-desk";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { myTickets } from "@/lib/support";

export const metadata = { title: "Help" };

export default async function Help({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const actor = await currentActor();
  const { order } = await searchParams;
  if (!actor) redirect(`/login?next=/help${order ? `?order=${encodeURIComponent(order)}` : ""}`);
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Help</h1>
        <p className="mt-2 mb-6 text-ink-2">Something wrong with an order? Tell us; a person on dabba support replies here.</p>
        <HelpDesk tickets={(await myTickets(actor)).map((t) => ({ id: t.id, subject: t.subject, status: t.status, orderId: t.orderId, messages: t.messages }))} orderId={order} />
      </main>
      <SiteFooter />
    </>
  );
}
