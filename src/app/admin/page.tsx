import { notFound, redirect } from "next/navigation";
import { AdminConsole } from "@/components/admin-console";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { dayFigures, queue } from "@/lib/support";

export const metadata = { title: "Support console", robots: { index: false } };

export default async function Admin() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/admin");
  if (actor.role !== "staff") notFound();
  const { orders, blocks, open } = await dayFigures();
  const initial = (await queue(actor, "open")).map((t) => ({ ...t, updatedAt: t.updatedAt.toISOString(), createdAt: t.createdAt.toISOString() }));
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Support console</h1>
        <p className="mt-2 text-ink-2">Staff only. Every action here is written to an append-only, hash-chained audit log.</p>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            ["Orders, last 24 h", orders.n],
            ["Blocked by a rule, last 24 h", blocks.n],
            ["Open requests", open.n],
          ].map(([label, n]) => (
            <div key={label as string} className="sticker bg-white p-4">
              <p className="text-xs font-bold text-muted">{label}</p>
              <p className="display text-3xl font-extrabold">{n}</p>
            </div>
          ))}
        </div>
        <div className="mt-8">
          <AdminConsole initial={initial} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
