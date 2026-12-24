import { redirect } from "next/navigation";
import { usualOrders } from "@/agent/context";
import { AddressBook } from "@/components/address-book";
import { ChangePassword, KeepGuest } from "@/components/account-forms";
import { DeleteAccount } from "@/components/delete-account";
import { isGuest } from "@/lib/account";
import { DislikesEditor } from "@/components/dislikes-editor";
import { listAddresses } from "@/lib/addresses";
import { LOCALITIES } from "@/lib/geo";
import { PasskeySetup } from "@/components/passkey-setup";
import { OwnModelSetup } from "@/components/own-model";
import { ownModelAvailable, ownModelSummary, PRESETS } from "@/lib/own-model";
import { hasPasskey } from "@/lib/passkeys";
import { HouseholdEditor } from "@/components/household-editor";
import { LearnedTastes } from "@/components/learned-tastes";
import { ProfileEditor } from "@/components/profile-editor";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Profile" };

export default async function Profile() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/profile");
  const usual = await usualOrders(actor);
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Your profile</h1>
        <p className="mt-2 text-ink-2">Every assistant you connect gets these rules, enforced by the server.</p>
        {isGuest(actor.email) && (
          <div className="sticker mt-6 bg-haldi/40 p-6">
            <h2 className="display text-2xl font-extrabold">Keep this guest account?</h2>
            <p className="mt-1 mb-3 text-sm text-ink-2">Guest accounts are deleted after 3 days. Add an email and password to keep your orders, chats, saved dabbas and addresses.</p>
            <KeepGuest />
          </div>
        )}
        <div className="sticker mt-6 bg-white p-6">
          <ProfileEditor
            initial={{
              name: actor.name,
              diet: actor.diet,
              allergens: actor.allergens,
              budget: actor.defaultBudget,
              city: actor.address.city,
              locality: actor.address.locality,
            }}
          />
        </div>
        <h2 className="display mt-10 text-3xl font-extrabold">Your addresses</h2>
        <p className="mt-1 text-ink-2">Save more than one, in any city Twiggy delivers to, and switch where orders go. Ordering for family in another city works the same way.</p>
        <div className="sticker mt-4 bg-white p-6">
          <AddressBook {...(await listAddresses(actor.id))} cities={Object.fromEntries(Object.entries(LOCALITIES).map(([c, ls]) => [c, ls.map((l) => l.name)]))} />
        </div>
        <h2 className="display mt-10 text-3xl font-extrabold">People you order for</h2>
        <p className="mt-1 text-ink-2">Family or flatmates with their own diet and allergies. A dish you order for someone must fit their rules, checked by the server.</p>
        <div className="sticker mt-4 bg-white p-6">
          <HouseholdEditor initial={actor.household} />
        </div>
        <h2 className="display mt-10 text-3xl font-extrabold">Foods you&apos;d rather not have</h2>
        <div className="sticker mt-4 bg-white p-6">
          <DislikesEditor initial={actor.preferences.dislikes ?? []} />
        </div>
        <h2 className="display mt-10 text-3xl font-extrabold">What Genie has learned</h2>
        <div className="sticker mt-4 bg-white p-6">
          <LearnedTastes spice={actor.preferences.spiceComfort} ratings={actor.preferences.spiceRatings ?? 0} usual={usual.map((u) => ({ name: u.name, restaurant: u.restaurant }))} />
        </div>
        <h2 className="display mt-10 text-3xl font-extrabold">Your own AI key</h2>
        <div className="sticker mt-4 bg-white p-6">
          <OwnModelSetup available={ownModelAvailable()} providers={PRESETS} current={await ownModelSummary(actor.id)} />
        </div>
        <h2 className="display mt-10 text-3xl font-extrabold">Passkey for big orders</h2>
        <div className="sticker mt-4 bg-white p-6">
          <PasskeySetup has={await hasPasskey(actor.id)} />
        </div>
        <h2 className="display mt-10 text-3xl font-extrabold">Your data</h2>
        <p className="mt-1 text-ink-2">
          What dabba keeps and why: <a className="font-bold underline" href="/privacy">privacy</a>.
        </p>
        <div className="sticker mt-4 bg-white p-6">
          <a className="btn btn-ghost" href="/api/orders/export" download>
            Download my orders (CSV)
          </a>
        </div>
        {!isGuest(actor.email) && !actor.email.endsWith("@twiggy.test") && (
          <div className="sticker mt-4 bg-white p-6">
            <ChangePassword />
          </div>
        )}
        <div className="sticker mt-4 bg-white p-6">
          <DeleteAccount email={actor.email} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
