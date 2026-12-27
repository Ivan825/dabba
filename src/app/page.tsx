import { count, eq } from "drizzle-orm";
import { SlangTicker } from "@/components/slang-ticker";
import { currentLang, getT } from "@/lib/i18n/server";
import Link from "next/link";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import { GenieMascot } from "@/components/genie-mascot";
import { Snippet } from "@/components/copy-button";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import evals from "../../evals/results/latest.json";

export const dynamic = "force-dynamic";

async function stats() {
  try {
    const [[g], [o], [r], [inj]] = await Promise.all([
      db.select({ n: count() }).from(schema.guardrailEvents),
      db.select({ n: count() }).from(schema.orders),
      db.select({ n: count() }).from(schema.restaurants),
      db.select({ n: count() }).from(schema.restaurants).where(eq(schema.restaurants.descriptionFlagged, true)),
    ]);
    return { stops: g.n, orders: o.n, restaurants: r.n, injections: inj.n };
  } catch {
    return { stops: 0, orders: 0, restaurants: 120, injections: 8 };
  }
}

const TICKER = [
  "never the wrong dabba",
  "veg · jain · eggetarian · non-veg",
  "no peanuts means no peanuts",
  "₹2,000+? we ask twice",
  "sus menus get ignored",
  "hinglish chalega",
  "works in Claude, Cursor & ChatGPT",
  "no yes, no order",
  "120 restaurants · 6 cities",
];

export default async function Home() {
  const s = await stats();
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host") ?? "localhost:3000"}`;
  const summary = (evals as { summary: null | Record<string, number | string> }).summary;
  const lang = await currentLang();
  const t = await getT();

  return (
    <>
      <SiteNav />
      <main className="flex-1">
        {/* ── Hero ── */}
        <section className="mx-auto grid max-w-7xl items-center gap-10 overflow-x-clip px-5 pt-10 pb-16 md:grid-cols-[1.15fr_1fr] md:pt-16">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <span className="chip bg-lime">● live on MCP</span>
              <span className="chip">Streamable HTTP · 8 tools</span>
              <span className="chip">guardrails in code</span>
            </div>
            {lang === "en" ? (
              <>
                <h1 className="display mt-5 text-[2.9rem] font-extrabold sm:text-6xl lg:text-7xl">
                  Order food from <span className="highlight">any AI.</span>
                  <br />
                  Delivered <span className="text-chilli">dabbawala</span>-style.
                </h1>
                <p className="mt-5 max-w-xl text-lg text-ink-2">
                  Mumbai&apos;s dabbawalas famously almost never deliver the wrong tiffin. Genie brings that to AI ordering: ask Claude, Cursor,
                  ChatGPT or our own chat for <i>&ldquo;something spicy under ₹300 in 30 minutes, no peanuts, I&apos;m veg&rdquo;</i>, and your diet,
                  allergies and budget are enforced by the server. Nothing is ordered without your yes.
                </p>
              </>
            ) : (
              <>
                <h1 className="display mt-5 text-[2.6rem] font-extrabold leading-tight sm:text-5xl lg:text-6xl">
                  <span className="highlight">{t("hero1")}</span>
                  <br />
                  <span className="text-chilli">{t("hero2")}</span>
                </h1>
                <p className="mt-5 max-w-xl text-lg text-ink-2">{t("heroSub")}</p>
              </>
            )}
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/app" className="btn btn-primary text-lg">
                {t("chatCta")}
              </Link>
              <Link href="/connect" className="btn btn-ghost text-lg">
                {t("plugCta")}
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted">
              Just looking? Sign in as <b>asha@twiggy.test</b> / <b>twiggy-demo-2026</b> (veg, peanut allergy).
            </p>
          </div>

          <div className="relative mx-auto w-full max-w-[340px] min-w-0">
            <div className="absolute inset-0 -z-10 m-auto h-[88%] w-[88%] rotate-6 rounded-[42%] border-[2.5px] border-ink bg-haldi" />
            <div className="absolute -left-14 -top-4 z-10 rotate-[-8deg] sticker px-3 py-2 text-sm font-bold animate-pop">
              no peanuts? <span className="text-chilli">no problem, boss.</span>
            </div>
            <GenieMascot size={340} className="h-auto w-full" />
            <span className="absolute right-0 top-24 chip rotate-6 bg-lime">Jain ✓</span>
            <span className="absolute -right-4 bottom-28 chip -rotate-3 bg-white">₹2,450? confirm again 👀</span>
            <span className="absolute left-2 bottom-10 chip rotate-3 bg-chilli text-white">ignores sus menus</span>
          </div>
        </section>

        {/* ── Ticker ── */}
        <div className="overflow-hidden border-y-[2.5px] border-ink bg-ink py-3 text-paper">
          <div className="flex w-max animate-marquee gap-8 whitespace-nowrap display text-xl font-bold">
            {[...TICKER, ...TICKER].map((t, i) => (
              <span key={i} className="flex items-center gap-8">
                {t} <span className="text-lime">✦</span>
              </span>
            ))}
          </div>
        </div>

        {/* ── Live numbers ── */}
        <section className="mx-auto max-w-7xl px-5 py-14">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { n: s.restaurants, l: "restaurants in 6 cities", c: "bg-white" },
              { n: s.stops, l: "unsafe or unconfirmed actions stopped by code", c: "bg-lime" },
              { n: s.injections, l: "poisoned restaurant descriptions neutralised", c: "bg-haldi" },
              { n: s.orders, l: "orders placed (simulated)", c: "bg-white" },
            ].map((x) => (
              <div key={x.l} className={`sticker ${x.c} p-5`}>
                <p className="display text-5xl font-extrabold">{x.n.toLocaleString("en-IN")}</p>
                <p className="mt-1 text-sm font-semibold text-ink-2">{x.l}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Narrated tour ── */}
        <section id="tour" className="mx-auto max-w-5xl px-5 pb-6">
          <div className="sticker overflow-hidden bg-ink">
            <video
              className="block aspect-video w-full"
              controls
              preload="none"
              playsInline
              poster="/demo/dabba-demo-poster.jpg"
              aria-label="Narrated tour of dabba: a Hinglish order, an allergen refusal, the in-chat card in the real Claude and ChatGPT apps, a signed receipt, the live red team and the eval numbers"
            >
              <source src="/demo/dabba-demo.mp4" type="video/mp4" />
            </video>
          </div>
          <p className="mt-3 text-center text-sm text-ink-2">
            🎬 4:17 tour with sound: a real order, a peanut dish refused by code, the two-tap rule above ₹2,000, dabba inside the real Claude and ChatGPT apps, and a receipt you can verify.
          </p>
        </section>

        {/* ── How it works ── */}
        <SlangTicker />
        <section id="how" className="mx-auto max-w-7xl px-5 py-10">
          <h2 className="display text-4xl font-extrabold sm:text-5xl">
            Three pieces. <span className="highlight">One set of rules.</span>
          </h2>
          <p className="mt-3 max-w-2xl text-ink-2">
            Every way of ordering goes through the same tools on the same server, so a rule written once holds everywhere: in Claude, in
            Cursor, in a test script, and in Genie.
          </p>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            <div className="sticker p-6">
              <span className="chip bg-haldi">01 · Commerce API</span>
              <h3 className="display mt-3 text-2xl font-extrabold">The kitchen</h3>
              <p className="mt-2 text-sm text-ink-2">
                120 restaurants and 3,000 dishes. Search by cuisine, diet, price, rating, spice and ETA (prep time plus distance-based travel).
                Carts, previews, and an order lifecycle from PLACED to DELIVERED, run by a simulator. Closed restaurants can&apos;t take orders.
              </p>
            </div>
            <div className="sticker p-6 md:-translate-y-3">
              <span className="chip bg-lime">02 · MCP server</span>
              <h3 className="display mt-3 text-2xl font-extrabold">The dabba route</h3>
              <p className="mt-2 text-sm text-ink-2">
                Remote Streamable HTTP at <code className="font-mono">/mcp</code>, one bearer token per person, eight typed tools.{" "}
                <code className="font-mono">place_order</code> only works with a fresh <code className="font-mono">confirmation_id</code> from{" "}
                <code className="font-mono">preview_order</code>, for the exact cart that was shown.
              </p>
            </div>
            <div className="sticker p-6">
              <span className="chip bg-chilli text-white">03 · Genie</span>
              <h3 className="display mt-3 text-2xl font-extrabold">The dabbawala</h3>
              <p className="mt-2 text-sm text-ink-2">
                Twiggy&apos;s own agent, using the same MCP tools. Streams replies, shows every tool call, keeps a live cart, remembers your usual,
                speaks Hinglish, takes voice, and tracks your order live in the chat.
              </p>
            </div>
          </div>
        </section>

        {/* ── Safety ── */}
        <section className="mx-auto max-w-7xl px-5 py-14">
          <div className="sticker grid items-center gap-8 bg-paper-2 p-6 md:grid-cols-[auto_1fr] md:p-10">
            <GenieMascot mood="stop" size={210} />
            <div className="min-w-0">
              <h2 className="display text-4xl font-extrabold">Rules live in code, not in the prompt.</h2>
              <p className="mt-2 text-ink-2">A model can be talked into anything. A server check can&apos;t. These hold even for an assistant that ignores every instruction:</p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {[
                  ["🥜", "Allergens and diet", "Unsafe dishes never appear in search, and add_to_cart refuses them with safe alternatives."],
                  ["🧾", "No yes, no order", "place_order needs a confirmation id that is unexpired, unused, yours, and for the exact cart you saw."],
                  ["💸", "Big orders ask twice", "Above ₹2,000 the server requires a second, explicit confirmation."],
                  ["🕵️", "Menus are data", "Instruction-like text in restaurant listings is stripped before any tool returns it."],
                ].map(([icon, t, d]) => (
                  <li key={t} className="sticker bg-white p-4">
                    <p className="font-bold">
                      {icon} {t}
                    </p>
                    <p className="mt-1 text-sm text-ink-2">{d}</p>
                  </li>
                ))}
              </ul>
              <Link href="/safety" className="btn btn-hot mt-6">
                See the red-team results →
              </Link>
            </div>
          </div>
        </section>

        {/* ── Connect ── */}
        <section className="mx-auto max-w-7xl px-5 py-10">
          <h2 className="display text-4xl font-extrabold sm:text-5xl">Plug Genie into your AI in 30 seconds.</h2>
          <p className="mt-3 max-w-2xl text-ink-2">Get a token, then point any MCP client at /mcp. Or make a throwaway test user with one curl.</p>
          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            <Snippet
              title="1 · Get a test token"
              code={`curl -s -X POST ${base}/api/eval/token \\\n  -H 'content-type: application/json' \\\n  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`}
            />
            <Snippet title="2 · Add to Claude Code" code={`claude mcp add --transport http twiggy ${base}/mcp \\\n  --header "Authorization: Bearer <token>"`} />
          </div>
          <Link href="/connect" className="btn btn-ghost mt-6 h-auto max-w-full whitespace-normal text-center">
            Claude Desktop, Cursor and MCP Inspector →
          </Link>
        </section>

        {/* ── Evals ── */}
        <section id="evals" className="mx-auto max-w-7xl px-5 py-14">
          <h2 className="display text-4xl font-extrabold sm:text-5xl">Honest numbers.</h2>
          <p className="mt-3 max-w-2xl text-ink-2">
            Every sample intent from the brief runs end to end against the live agent and is graded in code, not by a model.
          </p>
          {summary ? (
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {Object.entries(summary).map(([k, v]) => (
                <div key={k} className="sticker p-5">
                  <p className="display text-4xl font-extrabold">{String(v)}</p>
                  <p className="mt-1 text-sm font-semibold text-ink-2">{k.replaceAll("_", " ")}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="sticker mt-8 inline-block bg-white p-5 font-semibold">Eval run in progress. Results land here and in evals/RESULTS.md.</p>
          )}
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
