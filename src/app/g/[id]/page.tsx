import { notFound } from "next/navigation";
import { GroupRoom } from "@/components/group-room";
import { CopyButton } from "@/components/copy-button";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { currentActor } from "@/lib/auth";
import { groupView } from "@/lib/commerce/groups";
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
        <GroupRoom id={id} initial={view} isHost={isHost} />
      </main>
      <SiteFooter />
    </>
  );
}
