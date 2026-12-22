import { notFound } from "next/navigation";
import { GroupRoom } from "@/components/group-room";
import { CopyButton } from "@/components/copy-button";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { currentActor } from "@/lib/auth";
import { groupView, tableFit } from "@/lib/commerce/groups";
import { headers } from "next/headers";

export const metadata = { title: "Group order" };

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = await groupView(id).catch(() => null);
  if (!view) notFound();
  const actor = await currentActor().catch(() => null);
  const [g] = await db.select({ hostId: schema.groupOrders.hostId }).from(schema.groupOrders).where(eq(schema.groupOrders.id, id));
  const isHost = !!actor && actor.id === g.hostId;
  const h = await headers();
  const link = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/g/${id}`;
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        {isHost && (
          <div className="sticker mb-5 flex flex-wrap items-center gap-3 bg-lime/40 p-4">
            <b>Share this link with the table:</b>
            <code className="font-mono text-sm">{link}</code>
            <CopyButton text={link} label="Copy link" />
          </div>
        )}
        {isHost && <TableFit id={id} />}
        <GroupRoom id={id} initial={view} isHost={isHost} />
      </main>
      <SiteFooter />
    </>
  );
}

/** For the host: which restaurants serve everyone at the table best (ranked by the worst-served person). */
async function TableFit({ id }: { id: string }) {
  const fit = await tableFit(id);
  return (
    <div className="sticker mb-5 bg-white p-4">
      <p className="display text-xl font-extrabold">Best for the whole table</p>
      <p className="text-xs text-ink-2">
        Ranked by the person with the fewest choices ({fit.members.length} {fit.members.length === 1 ? "person" : "people"} so far; it updates as friends join).
      </p>
      <ol className="mt-2 grid gap-2 sm:grid-cols-3">
        {fit.best.map((b) => (
          <li key={b.restaurant_id} className={`rounded-xl border-2 border-ink p-2 text-sm ${b.restaurant_id === fit.current ? "bg-lime/40" : ""}`}>
            <b>{b.name}</b> <span className="text-xs text-muted">{b.cuisine} · ★ {b.rating}</span>
            <br />
            <span className="text-xs">
              worst-served: {b.worst_served.name} with {b.worst_served.count} dishes{b.restaurant_id === fit.current ? " · current pick" : ""}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
