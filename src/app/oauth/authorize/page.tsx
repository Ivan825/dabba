import { redirect } from "next/navigation";
import { GenieMascot } from "@/components/genie-mascot";
import { SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { findClient } from "@/lib/oauth";

export const metadata = { title: "Connect an app" };

type Q = Record<string, string | undefined>;

function Problem({ text }: { text: string }) {
  return (
    <>
      <SiteNav />
      <main className="mx-auto max-w-lg flex-1 px-5 py-16 text-center">
        <GenieMascot mood="stop" size={180} />
        <p className="sticker mt-4 bg-white p-4 font-semibold">{text}</p>
      </main>
    </>
  );
}

/** OAuth consent: a signed-in person allows an MCP client to order on their behalf, within their rules. */
export default async function Authorize({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  if (q.response_type !== "code") return <Problem text="This app asked for an unsupported response type." />;
  if (q.code_challenge_method !== "S256" || !q.code_challenge) return <Problem text="This app must use PKCE (S256)." />;
  if (!q.client_id) return <Problem text="This app didn't say who it is (no client_id)." />;
  const found = await findClient(q.client_id);
  if ("error" in found) return <Problem text={found.error} />;
  const client = found.client;
  if (!q.redirect_uri || !client.redirectUris.includes(q.redirect_uri)) return <Problem text="This app asked to send you back to an address it didn't register." />;
  const returnTo = new URL(q.redirect_uri);
  const returnLabel = ["localhost", "127.0.0.1", "[::1]"].includes(returnTo.hostname) ? "an app on this computer" : returnTo.protocol === "https:" ? returnTo.hostname : `the ${returnTo.protocol.replace(":", "")} app`;

  const actor = await currentActor();
  if (!actor) {
    const here = `/oauth/authorize?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString()}`;
    redirect(`/login?next=${encodeURIComponent(here)}`);
  }

  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-xl flex-1 px-5 py-12">
        <div className="sticker bg-white p-7 text-center">
          <GenieMascot mood="happy" size={150} />
          <h1 className="display mt-2 text-3xl font-extrabold">
            Let <span className="highlight">{client.name}</span> order for you?
          </h1>
          <p className="mt-3 text-ink-2">
            It will be able to search Twiggy, build your cart, preview orders and place them after you confirm, as <b>{actor.name}</b>.
          </p>
          <p className="mt-3 text-sm text-muted">
            {client.metadataUrl ? (
              <>
                Identity published at <b className="font-mono text-ink">{new URL(client.metadataUrl).hostname}</b>
              </>
            ) : (
              <>The name above is what the app says it is</>
            )}
            {" · "}you&apos;ll return to <b className="text-ink">{returnLabel}</b>
          </p>
          <ul className="mt-5 space-y-1.5 text-left text-sm">
            <li>✅ Your diet ({actor.diet}){actor.allergens.length ? ` and allergies (${actor.allergens.join(", ")})` : ""} are enforced by Twiggy&apos;s server.</li>
            <li>✅ Every order needs a fresh preview; above ₹2,000 it needs a second confirmation.</li>
            <li>🚫 It can&apos;t change your address or see your password.</li>
            <li>↩️ Revoke it any time from Connect AI.</li>
          </ul>
          <form method="post" action="/api/oauth/approve" className="mt-6 flex justify-center gap-3">
            {["client_id", "redirect_uri", "state", "code_challenge"].map((k) => (
              <input key={k} type="hidden" name={k} value={q[k] ?? ""} />
            ))}
            <button name="decision" value="deny" className="btn btn-ghost">
              Deny
            </button>
            <button name="decision" value="allow" className="btn btn-primary">
              Allow →
            </button>
          </form>
        </div>
      </main>
    </>
  );
}
