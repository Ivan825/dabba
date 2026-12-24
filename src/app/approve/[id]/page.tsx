import { notFound, redirect } from "next/navigation";
import { ApprovalButtons } from "@/components/approval-buttons";
import { GenieMascot } from "@/components/genie-mascot";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { approvalView } from "@/lib/commerce/approvals";

export const metadata = { title: "Approve an order" };

/** Where the person approves an order an assistant previewed (for assistants set to ask first). */
export default async function ApprovePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await currentActor();
  if (!actor) redirect(`/login?next=/approve/${encodeURIComponent(id)}`);
  const v = await approvalView(actor, id).catch(() => null);
  if (!v) notFound();
  const mood = v.status === "approved" || v.status === "placed" ? "party" : v.status === "declined" || v.status === "expired" ? "stop" : "thinking";
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 py-10">
        <div className="sticker bg-white p-6">
          <div className="flex items-center gap-4">
            <GenieMascot mood={mood} size={110} />
            <div>
              <p className="chip bg-haldi text-[11px] uppercase tracking-wider">Approval needed</p>
              <h1 className="display mt-2 text-3xl font-extrabold leading-tight">
                {v.assistant ?? "An assistant"} wants to order for you
              </h1>
            </div>
          </div>
          <div className="mt-5 rounded-xl border-2 border-ink bg-paper p-4">
            <p className="font-bold">{v.restaurant}</p>
            <ul className="mt-2 space-y-1 text-sm">
              {v.items.map((i, k) => (
                <li key={k} className="flex justify-between gap-3">
                  <span>
                    {i.quantity} × {i.name}
                    {i.for?.length ? <span className="text-muted"> · for {i.for.join(", ")}</span> : null}
                  </span>
                  <span>₹{i.line_total.toLocaleString("en-IN")}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-end justify-between border-t-2 border-dashed border-ink/30 pt-3">
              <span className="text-sm text-ink-2">
                ~{v.eta_minutes} min → {v.deliver_to}
              </span>
              <span className="display text-2xl font-extrabold">₹{v.total.toLocaleString("en-IN")}</span>
            </div>
          </div>
          <ApprovalButtons id={v.confirmation_id} total={v.total} asksTwice={v.asks_twice} needsPasskey={v.needs_passkey} status={v.status} assistant={v.assistant ?? "the assistant"} />
          <p className="mt-4 text-xs text-muted">
            Your diet, allergies and limits were already checked by the server. Nothing is ordered until you approve here and the assistant places it. This preview expires at{" "}
            {new Date(v.expires_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
