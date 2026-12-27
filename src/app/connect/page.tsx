import Link from "next/link";
import { headers } from "next/headers";
import { CopyButton, Snippet } from "@/components/copy-button";
import { ConnectPicker, FirstCallWatcher } from "@/components/connect-picker";
import { GenieMascot } from "@/components/genie-mascot";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { TokenManager } from "@/components/token-manager";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentActor } from "@/lib/auth";
import { recentActivity } from "@/lib/commerce/activity";
import { CLIENTS } from "@/lib/connect-clients";

const CLIENT_COUNT = CLIENTS.length;

export const metadata = { title: "Connect your AI" };

export default async function Connect() {
  const actor = await currentActor();
  const h = await headers();
  const base = process.env.APP_URL && !process.env.APP_URL.includes("localhost") ? process.env.APP_URL : `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const url = `${base}/mcp`;
  const activity = actor ? await recentActivity(actor) : [];
  const tokens = actor
    ? (
        await db
          .select({ id: schema.apiTokens.id, label: schema.apiTokens.label, prefix: schema.apiTokens.prefix, createdAt: schema.apiTokens.createdAt, lastUsedAt: schema.apiTokens.lastUsedAt, limits: schema.apiTokens.limits })
          .from(schema.apiTokens)
          .where(and(eq(schema.apiTokens.userId, actor.id), isNull(schema.apiTokens.revokedAt)))
          .orderBy(desc(schema.apiTokens.createdAt))
      ).map((t) => ({ ...t, createdAt: t.createdAt.toISOString(), lastUsedAt: t.lastUsedAt?.toISOString() ?? null }))
    : [];

  return (
    <>
      <SiteNav active="/connect" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div>
            <span className="chip bg-lime">MCP · Streamable HTTP</span>
            <h1 className="display mt-3 text-5xl font-extrabold">Plug Genie into your AI.</h1>
            <p className="mt-3 max-w-2xl text-lg text-ink-2">
              One endpoint, one bearer token per person. Your assistant gets the eight Twiggy tools; your diet, allergies and budget come along
              automatically, and the server holds the rules.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <code className="sticker max-w-full break-all bg-white px-3 py-1.5 font-mono text-sm">{url}</code>
              <CopyButton text={url} label="Copy URL" />
            </div>
          </div>
          <GenieMascot mood="party" size={190} />
        </div>

        <section className="mt-10 sticker bg-lime/20 p-6">
          <span className="chip bg-white">{CLIENT_COUNT} assistants · sign in or token</span>
          <h2 className="display mt-2 text-3xl font-extrabold">Pick your assistant</h2>
          <p className="mt-1 text-ink-2">One-click buttons where your app has them; otherwise one command, one config, or three steps. Your diet, allergies and budget come along automatically.</p>
          {actor && (
            <div className="mt-4">
              <FirstCallWatcher />
            </div>
          )}
          <div className="mt-5">
            <ConnectPicker url={url} signedIn={!!actor} />
          </div>
        </section>

        <section className="mt-10 sticker bg-paper-2 p-6">
          <h2 className="display text-2xl font-extrabold">Tokens, for apps that want one</h2>
          {actor ? (
            <div className="mt-4">
              <TokenManager base={base} initialTokens={tokens} />
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <p className="text-ink-2">
                <Link href="/login?next=/connect" className="font-bold underline">
                  Sign in
                </Link>{" "}
                to create a token for your own profile, or make a throwaway test user:
              </p>
              <Snippet
                title="Test token (POST /api/eval/token)"
                code={`curl -s -X POST ${base}/api/eval/token \\\n  -H 'content-type: application/json' \\\n  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`}
              />
            </div>
          )}
        </section>

        {actor && (
          <section className="mt-10 sticker bg-white p-6">
            <h2 className="display text-2xl font-extrabold">What your assistants did</h2>
            <p className="mt-1 text-sm text-ink-2">Every tool call made for you in the last 7 days, by Genie or a connected assistant, with what happened. Only a short summary is kept.</p>
            {activity.length === 0 ? (
              <p className="mt-4 text-sm text-muted">Nothing yet. Connect an assistant above, or chat with Genie.</p>
            ) : (
              <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Recent tool calls">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-muted">
                    <tr>
                      <th className="py-1 pr-3">When (IST)</th>
                      <th className="py-1 pr-3" title="Calls made for the same message share a request id">Request</th>
                      <th className="py-1 pr-3">Who</th>
                      <th className="py-1 pr-3">Tool</th>
                      <th className="py-1 pr-3">Details</th>
                      <th className="py-1">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activity.map((a, i) => (
                      <tr key={i} className="border-t border-ink/10">
                        <td className="whitespace-nowrap py-1.5 pr-3 font-mono text-xs">{a.at.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="py-1.5 pr-3 font-mono text-[11px] text-muted">{a.requestId ? a.requestId.slice(-6) : "–"}</td>
                        <td className="py-1.5 pr-3 font-semibold">{a.via}</td>
                        <td className="py-1.5 pr-3 font-mono text-xs">{a.tool}</td>
                        <td className="py-1.5 pr-3 text-ink-2">{a.summary}</td>
                        <td className="whitespace-nowrap py-1.5">
                          {a.ok ? <span className="chip bg-lime text-[11px]">ok · {a.ms} ms</span> : <span className="chip bg-chilli/15 text-[11px]">{a.errorCode}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}


        <section className="mt-10 grid gap-5 md:grid-cols-2">
          <div className="sticker bg-white p-6">
            <h2 className="display text-2xl font-extrabold">Then say what you want</h2>
            <ul className="mt-3 space-y-2 text-ink-2">
              <li>“Order something spicy under ₹300 that arrives in 30 minutes.”</li>
              <li>“Chicken biryani for two, the best-rated one near me.”</li>
              <li>“Make it two, and swap the paneer for something less spicy.”</li>
              <li>“Where&apos;s my order?”</li>
            </ul>
          </div>
          <div className="sticker bg-white p-6">
            <h2 className="display text-2xl font-extrabold">What your AI can&apos;t do</h2>
            <ul className="mt-3 space-y-2 text-ink-2">
              <li>🚫 Add a dish with your allergen or outside your diet.</li>
              <li>🚫 Place an order without a fresh preview of the exact cart.</li>
              <li>🚫 Skip the second confirmation above ₹2,000.</li>
              <li>🚫 Change your address or see another person&apos;s orders.</li>
            </ul>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
