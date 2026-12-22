import { redirect } from "next/navigation";
import { ProfileEditor } from "@/components/profile-editor";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";

export const metadata = { title: "Profile" };

export default async function Profile() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/profile");
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Your profile</h1>
        <p className="mt-2 text-ink-2">Every assistant you connect gets these rules, enforced by the server.</p>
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
      </main>
      <SiteFooter />
    </>
  );
}
