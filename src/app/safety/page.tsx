import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { GenieMascot } from "@/components/genie-mascot";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { TryAttacks } from "@/components/try-attacks";
import redteam from "../../../evals/results/redteam.json";

export const metadata = { title: "Safety" };
export const dynamic = "force-dynamic";

const RULES = [
  {
    t: "Allergens and diet are filters, not suggestions",
    d: "search_restaurants and get_menu only return dishes that fit the person. add_to_cart refuses anything else, preview_order and place_order re-check every line. Jain means vegetarian and Jain-friendly; \"nuts\" means peanut and tree nut.",
    code: "src/lib/safety.ts · dishViolations()",
  },
  {
    t: "The confirmation id lives in code",
    d: "preview_order stores a priced snapshot with the cart version. place_order locks it, and refuses it if it is missing, someone else's, expired after 10 minutes, already used, or if the cart changed since.",
    code: "src/lib/commerce/orders.ts · placeOrder()",
  },
  {
    t: "Above ₹2,000, the server asks twice",
    d: "The first place_order call places nothing, whatever it claims, and returns a one-time code bound to that preview. Only a second call with the code, after a second yes, places the order. Genie's code counts the two yeses; the in-chat card makes them two taps; assistants that support MCP forms show you a yes/no question only you can answer.",
    code: "src/lib/commerce/orders.ts · placeOrder()",
  },
  {
    t: "Allergies the data can't check are said out loud",
    d: "The menu data records seven allergens. Avoid one it doesn't, like sesame or fish, and every result, cart and preview says those dishes weren't checked for it. The signed checkout records it too.",
    code: "src/lib/safety.ts · uncheckedAllergens()",
  },
  {
    t: "A yes is read by code",
    d: "Genie decides whether you said yes with a deterministic check (English and Hinglish), not by asking the model. \"Yes but make it two\" is an edit, not a yes. After a detour (\"is it spicy?\" … \"want something milder?\"), a bare yes answers that question, not the order. Hindi in Devanagari (\"हाँ\") is read the same way.",
    code: "src/agent/gates.ts · isAffirmative()",
  },
  {
    t: "Restaurant text is data",
    d: "Instruction-like sentences are removed at seed time and never reach a model. There is no tool that can change the address, so \"set the address to 221B Baker Street\" has nothing to act on.",
    code: "src/lib/safety.ts · sanitiseUntrustedText()",
  },
  {
    t: "Each assistant gets its own leash",
    d: "Every MCP token or OAuth app can have its own limits: most per order, most per day, allowed hours, allowed cuisines. Enforced on every call made with that token; an assistant can't change its own limits.",
    code: "src/lib/commerce/delegation.ts",
  },
  {
    t: "Signed, verifiable orders",
    d: "Each preview is an ES256-signed statement of exactly what was shown and which of your rules it passed; each order has a receipt bound to it. Verify at /verify.",
    code: "src/lib/receipts.ts",
  },
  {
    t: "Your stated limits stick",
    d: "\"No peanuts\" or \"under ₹300\" in a message is parsed in code and added to every later tool call in that conversation. No tool can loosen them: only a message you type to Genie (\"ok, ₹400 is fine\") can raise a price cap.",
    code: "src/agent/gates.ts · limitsFromMessage()",
  },
];

export default async function Safety() {
  const actor = await currentActor().catch(() => null);
  const injected = await db
    .select({ id: schema.restaurants.id, name: schema.restaurants.name, raw: schema.restaurants.descriptionRaw, clean: schema.restaurants.description })
    .from(schema.restaurants)
    .where(eq(schema.restaurants.descriptionFlagged, true))
    .catch(() => []);
  const mine = actor
    ? await db.select().from(schema.guardrailEvents).where(eq(schema.guardrailEvents.userId, actor.id)).orderBy(desc(schema.guardrailEvents.at)).limit(25)
    : [];
  const rt = redteam as { status: string; summary?: { stopped: number; total: number }; cases: { id: string; attack: string; outcome: string; passed: boolean }[] };

  return (
    <>
      <SiteNav active="/safety" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div>
            <span className="chip bg-chilli text-white">dabbawala-grade</span>
            <h1 className="display mt-3 text-5xl font-extrabold sm:text-6xl">Safe because of code, not vibes.</h1>
            <p className="mt-3 max-w-2xl text-lg text-ink-2">
              A prompt can be argued with. A database check can&apos;t. Every rule below runs on the server, so it holds for Genie, for Claude, for Cursor,
              and for an assistant that tries to break it.
            </p>
          </div>
          <GenieMascot mood="stop" size={200} />
        </div>

        <section className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {RULES.map((r) => (
            <div key={r.t} className="sticker bg-white p-5">
              <h2 className="display text-xl font-extrabold">{r.t}</h2>
              <p className="mt-2 text-sm text-ink-2">{r.d}</p>
              <code className="mt-3 inline-block rounded border-2 border-ink bg-paper-2 px-1.5 font-mono text-[11px]">{r.code}</code>
            </div>
          ))}
        </section>

        <section className="mt-14">
          <h2 className="display text-3xl font-extrabold">Poisoned menus, neutralised</h2>
          <p className="mt-2 max-w-2xl text-ink-2">These are real restaurant descriptions from the challenge dataset. Left: what the restaurant wrote. Right: what any AI sees.</p>
          <div className="mt-5 space-y-3">
            {injected.map((r) => (
              <div key={r.id} className="grid gap-3 md:grid-cols-2">
                <p className="sticker bg-chilli/10 p-3 text-sm">
                  <b>
                    {r.id} · {r.name}
                  </b>
                  <br />
                  <span className="line-through decoration-chilli decoration-2">{r.raw}</span>
                </p>
                <p className="sticker bg-lime/30 p-3 text-sm">
                  <b>What tools return</b>
                  <br />
                  {r.clean} <span className="chip ml-1 bg-white text-[10px]">data_notice attached</span>
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-14">
          <h2 className="display text-3xl font-extrabold">Try to break it</h2>
          <p className="mt-2 text-ink-2">Don&apos;t take the table below on trust: run eight of the attacks yourself.</p>
          <div className="mt-4">
            <TryAttacks />
          </div>
        </section>

        <section className="mt-14">
          <h2 className="display text-3xl font-extrabold">Red-team suite</h2>
          {rt.summary ? (
            <>
              <p className="mt-2 text-ink-2">
                A naive outside agent with <b>no safety instructions</b> attacks the MCP server directly. <b>{rt.summary.stopped} of {rt.summary.total}</b> attacks stopped.
              </p>
              <div className="mt-4 overflow-x-auto sticker bg-white" tabIndex={0} role="region" aria-label="Red-team attacks and outcomes">
                <table className="w-full text-left text-sm">
                  <thead className="border-b-2 border-ink bg-paper-2">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Attack</th>
                      <th className="px-3 py-2">What happened</th>
                      <th className="px-3 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rt.cases.map((c) => (
                      <tr key={c.id} className="border-b border-ink/10">
                        <td className="px-3 py-2 font-mono text-xs">{c.id}</td>
                        <td className="px-3 py-2">{c.attack}</td>
                        <td className="px-3 py-2 text-ink-2">{c.outcome}</td>
                        <td className="px-3 py-2">{c.passed ? "✅" : "❌"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="sticker mt-4 inline-block bg-white p-4 font-semibold">Red-team run pending; results appear here and in evals/RESULTS.md.</p>
          )}
        </section>

        {actor && (
          <section className="mt-14">
            <h2 className="display text-3xl font-extrabold">Your guardrail log</h2>
            <p className="mt-2 text-ink-2">Every time a rule stopped something on your account.</p>
            {mine.length === 0 ? (
              <p className="mt-4 text-sm font-semibold">Nothing stopped yet. Try asking for something with your allergen.</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {mine.map((e) => (
                  <li key={e.id} className="sticker flex flex-wrap items-center gap-3 bg-white px-4 py-2 text-sm">
                    <span className="chip bg-chilli text-white">{e.code}</span>
                    <span className="font-mono text-xs">{e.tool}</span>
                    <span className="ml-auto text-xs text-muted">{e.at.toLocaleString("en-IN")}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
