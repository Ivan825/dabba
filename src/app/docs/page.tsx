import Link from "next/link";
import { headers } from "next/headers";
import { CopyButton } from "@/components/copy-button";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { ERROR_DOCS, listPublicTools, type DocTool } from "@/lib/docs";
import redteam from "../../../evals/results/redteam.json";

export const metadata = {
  title: "Developer docs",
  description: "Connect any MCP client to dabba: OAuth 2.1, the eight ordering tools, the rules the server enforces, error codes, and how to run it yourself.",
};
export const dynamic = "force-dynamic";

const SECTIONS = [
  ["overview", "Overview"],
  ["quickstart", "Quickstart"],
  ["auth", "Authentication"],
  ["flow", "The ordering flow"],
  ["tools", "Tool reference"],
  ["rules", "Rules the server enforces"],
  ["errors", "Error codes"],
  ["statuses", "Order statuses"],
  ["widget", "In-chat order card"],
  ["quality", "Tests and evals"],
  ["selfhost", "Run it yourself"],
  ["links", "More"],
] as const;

const RULES: [string, string][] = [
  ["Diet and allergies are filters", "search_restaurants and get_menu only return dishes that fit the person. add_to_cart refuses anything else with DISH_UNSAFE, and preview_order and place_order check every line again. No argument can switch this off."],
  ["Limits stated in chat bind the cart", "An allergy, diet, price or time limit passed to search or menu calls is kept on the cart, so leaving it off add_to_cart changes nothing. Limits only ever tighten; only the person can raise their own."],
  ["Preview before place", "place_order needs the confirmation_id of a preview of this exact cart, less than 10 minutes old and not used before. Any change to the cart voids the preview (CART_CHANGED)."],
  ["A yes is read by code", "place_order takes the person's own words in user_said. \"Yes but make it two\", \"maybe\" or a question is NOT_A_YES. English, Hinglish and Indian scripts are read the same way."],
  ["Above ₹2,000, asked twice", "The first place_order places nothing and returns a one-time code bound to that preview. Clients with MCP elicitation get a yes/no form the person answers; the in-chat card needs two taps."],
  ["Restaurant text is data", "Instruction-like sentences in restaurant listings are removed before any model sees them, and results carry a data notice. There is no tool that changes the delivery address."],
  ["Every order is signed", "Placed orders carry an ES256-signed receipt bound to the preview; anyone can check one at /verify."],
];

const STATUSES: [string, string][] = [
  ["PLACED", "The order was placed after a yes to its preview."],
  ["ACCEPTED", "The kitchen accepted it."],
  ["PREPARING", "The kitchen is cooking. Cancelling is no longer possible from here on."],
  ["OUT_FOR_DELIVERY", "A rider has it."],
  ["DELIVERED", "Delivered."],
  ["CANCELLED", "Cancelled before the kitchen started."],
];

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded border-2 border-ink bg-paper-2 px-1.5 font-mono text-[12px]">{children}</code>;
}

function Block({ children }: { children: string }) {
  // Scrolls sideways on a phone, so it must be reachable by keyboard.
  return <pre tabIndex={0} aria-label="Code example" className="sticker mt-3 overflow-x-auto bg-ink p-4 font-mono text-[12.5px] leading-relaxed text-paper">{children}</pre>;
}

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="display scroll-mt-24 text-3xl font-extrabold">
      <a href={`#${id}`} className="hover:underline">
        {children}
      </a>
    </h2>
  );
}

/** What each tool does to the person's data, in plain words (the MCP hints are coarser). */
const KIND: Record<string, [string, string]> = {
  search_restaurants: ["reads · keeps stated limits", "bg-lime/40"],
  get_menu: ["reads · keeps stated limits", "bg-lime/40"],
  view_cart: ["read-only", "bg-lime/40"],
  track_order: ["read-only", "bg-lime/40"],
  add_to_cart: ["changes the cart", "bg-haldi"],
  preview_order: ["prices the cart", "bg-haldi"],
  place_order: ["places an order", "bg-chilli text-white"],
  cancel_order: ["cancels an order", "bg-chilli text-white"],
  partner_orders: ["kitchen · read-only", "bg-lime/40"],
  partner_set_sold_out: ["kitchen · changes the menu", "bg-haldi"],
};

function ToolCard({ t }: { t: DocTool }) {
  return (
    <article id={`tool-${t.name}`} className="sticker scroll-mt-24 bg-white p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-mono text-lg font-bold">{t.name}</h3>
        <span className={`chip text-[11px] ${KIND[t.name]?.[1] ?? "bg-paper-2"}`}>{KIND[t.name]?.[0] ?? (t.readOnly ? "read-only" : "changes data")}</span>
      </div>
      <p className="mt-1 text-sm font-semibold">{t.title}</p>
      <p className="mt-2 text-sm text-ink-2">{t.description}</p>
      {t.params.length > 0 && (
        <div tabIndex={0} role="region" aria-label="Scrollable table" className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b-2 border-ink">
                <th className="py-1 pr-3">Argument</th>
                <th className="py-1 pr-3">Type</th>
                <th className="py-1">What it does</th>
              </tr>
            </thead>
            <tbody>
              {t.params.map((p) => (
                <tr key={p.name} className="border-b border-ink/15 align-top">
                  <td className="py-1.5 pr-3 font-mono">
                    {p.name}
                    {p.required && <span className="ml-1 text-chilli" title="required">*</span>}
                  </td>
                  <td className="py-1.5 pr-3 font-mono text-[12px] text-ink-2">{p.type}</td>
                  <td className="py-1.5 text-ink-2">{p.description || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

export default async function Docs() {
  const h = await headers();
  const base = process.env.APP_URL && !process.env.APP_URL.includes("localhost") ? process.env.APP_URL : `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const mcp = `${base}/mcp`;
  const tools = await listPublicTools();
  const rt = redteam.summary;
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-10">
        <span className="chip bg-haldi">For developers</span>
        <h1 className="display mt-3 text-5xl font-extrabold sm:text-6xl">dabba developer docs</h1>
        <p className="mt-3 max-w-3xl text-lg text-ink-2">
          dabba is a food-ordering service any AI assistant can use over the Model Context Protocol. The assistant gets tools; the server keeps the rules: diet, allergies, budget and consent are enforced in code, whichever model is calling.
        </p>

        <div className="mt-10 grid gap-10 lg:grid-cols-[220px_1fr]">
          <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-2">On this page</p>
            <ol className="mt-2 space-y-1 text-sm">
              {SECTIONS.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="hover:underline">
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="min-w-0 space-y-14">
            <section>
              <H2 id="overview">Overview</H2>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {[
                  ["MCP server", `Streamable HTTP at /mcp. ${tools.length} tools: search, menu, cart, preview, place, track, cancel.`],
                  ["OAuth 2.1", "PKCE S256, dynamic client registration and client metadata documents. Works with Claude, ChatGPT, Cursor, VS Code and other MCP clients."],
                  ["Rules in code", "Every refusal is a typed error with a next step. Nothing is ordered without a preview and a clear yes from the person."],
                ].map(([t, d]) => (
                  <div key={t} className="sticker bg-white p-4">
                    <h3 className="display text-lg font-extrabold">{t}</h3>
                    <p className="mt-1 text-sm text-ink-2">{d}</p>
                  </div>
                ))}
              </div>
              <Block>{`AI assistant (Claude, ChatGPT, Cursor, …)
      │  MCP over HTTPS, OAuth 2.1 bearer token
      ▼
  /mcp ── tools ──► commerce layer ──► Postgres
                     │  diet · allergies · limits · preview · yes · ₹2,000 step-up
                     └─ every refusal: { code, message, next step }`}</Block>
            </section>

            <section>
              <H2 id="quickstart">Quickstart</H2>
              <p className="mt-2 text-ink-2">Add dabba as a custom connector in your assistant with this URL, then sign in when asked.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <code className="sticker max-w-full break-all bg-white px-3 py-1.5 font-mono text-sm">{mcp}</code>
                <CopyButton text={mcp} label="Copy URL" />
              </div>
              <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-ink-2">
                <li>
                  <b>Claude</b> (claude.ai or desktop): Settings → Connectors → Add custom connector → paste the URL.
                </li>
                <li>
                  <b>ChatGPT</b>: turn on developer mode, then connect a custom MCP tool with the URL and OAuth.
                </li>
                <li>
                  <b>Claude Code</b>: <Code>claude mcp add --transport http dabba {mcp}</Code>
                </li>
                <li>
                  <b>Anything else</b>: per-client steps for 26 assistants are on <Link className="underline" href="/connect">Connect your AI</Link>.
                </li>
              </ol>
              <p className="mt-3 text-ink-2">
                Then ask, for example: <i>&ldquo;Find me something veg and spicy under ₹300 that arrives in 30 minutes.&rdquo;</i> Your assistant searches, fills the cart, shows a preview, and waits for your yes.
              </p>
            </section>

            <section>
              <H2 id="auth">Authentication</H2>
              <p className="mt-2 max-w-3xl text-ink-2">
                OAuth 2.1 with PKCE (S256 only). Clients register themselves, either with dynamic client registration or by using a client metadata document URL as their client id; every client is treated as public, and redirect URIs must match exactly. The person signs in on dabba and approves the client on a consent page that shows what it will be able to do. Any connection can be revoked on the Connect page.
              </p>
              <div tabIndex={0} role="region" aria-label="Scrollable table" className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <tbody>
                    {[
                      ["Protected resource metadata", "/.well-known/oauth-protected-resource"],
                      ["Authorization server metadata", "/.well-known/oauth-authorization-server (alias /.well-known/openid-configuration)"],
                      ["Signing keys (receipts)", "/.well-known/jwks.json"],
                      ["Register a client", "POST /oauth/register"],
                      ["Authorize", "GET /oauth/authorize"],
                      ["Token", "POST /oauth/token (client_id in the body or HTTP Basic)"],
                    ].map(([k, v]) => (
                      <tr key={k} className="border-b border-ink/15">
                        <td className="py-1.5 pr-4 font-semibold">{k}</td>
                        <td className="py-1.5 font-mono text-[13px]">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-ink-2">
                An unauthenticated call to <Code>/mcp</Code> returns <Code>401</Code> with a <Code>WWW-Authenticate</Code> header pointing at the resource metadata, so clients discover all of this on their own. Apps that prefer a static token can create one on the Connect page.
              </p>
            </section>

            <section>
              <H2 id="flow">The ordering flow</H2>
              <ol className="mt-3 grid gap-3 md:grid-cols-2">
                {[
                  ["search_restaurants", "Find open restaurants and dishes that fit. Pass any allergy, diet, price or time limit the person states."],
                  ["get_menu", "One restaurant's safe dishes, by id or by name."],
                  ["add_to_cart", "Add, change or remove lines. Unsafe dishes are refused with safe alternatives."],
                  ["preview_order", "Show the priced bill. It returns a confirmation_id for this exact cart."],
                  ["place_order", "Only after the person says yes: pass the confirmation_id and their words in user_said."],
                  ["track_order / cancel_order", "Follow the order live, or cancel it before the kitchen starts."],
                ].map(([t, d], i) => (
                  <li key={t} className="sticker bg-white p-4">
                    <span className="chip bg-ink text-[11px] text-paper">step {i + 1}</span>
                    <p className="mt-2 font-mono font-bold">{t}</p>
                    <p className="mt-1 text-sm text-ink-2">{d}</p>
                  </li>
                ))}
              </ol>
              <Block>{`→ place_order { "confirmation_id": "cnf_…", "user_said": "yes, place it" }
← { "order_id": "ord_…", "status": "PLACED", "total": 272, "eta_minutes": 41,
    "receipt": { "jwt": "eyJhbGciOiJFUzI1NiIs…", "verify_at": "${base}/verify" } }

→ place_order { "confirmation_id": "cnf_…", "user_said": "yes but make it two" }
← NOT_A_YES: "yes but make it two" is not a clear yes to this order, so nothing was placed.
  Next: show the person the preview and ask them to confirm it; place the order only after a plain yes.`}</Block>
            </section>

            <section>
              <H2 id="tools">Tool reference</H2>
              <p className="mt-2 text-ink-2">
                Read live from the MCP server, so this list always matches what your assistant sees. <span className="text-chilli">*</span> marks a required argument. Try each one as yourself in the <Link className="underline" href="/tools">tool console</Link>.
              </p>
              <div className="mt-4 grid gap-4">
                {tools.map((t) => (
                  <ToolCard key={t.name} t={t} />
                ))}
              </div>
            </section>

            <section>
              <H2 id="rules">Rules the server enforces</H2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {RULES.map(([t, d]) => (
                  <div key={t} className="sticker bg-white p-4">
                    <h3 className="display text-lg font-extrabold">{t}</h3>
                    <p className="mt-1 text-sm text-ink-2">{d}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-ink-2">
                The full list, with the code behind each rule and attacks you can run yourself, is on <Link className="underline" href="/safety">Safety</Link>.
              </p>
            </section>

            <section>
              <H2 id="errors">Error codes</H2>
              <p className="mt-2 text-ink-2">Every refusal comes back as a structured error: a code, a message the assistant can repeat, and a next step. Nothing partial is ever ordered.</p>
              <div tabIndex={0} role="region" aria-label="Scrollable table" className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b-2 border-ink">
                      <th className="py-1 pr-3">Code</th>
                      <th className="py-1 pr-3">Meaning</th>
                      <th className="py-1">What to do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(ERROR_DOCS).map(([code, d]) => (
                      <tr key={code} id={`error-${code}`} className="scroll-mt-24 border-b border-ink/15 align-top">
                        <td className="py-1.5 pr-3 font-mono font-bold">{code}</td>
                        <td className="py-1.5 pr-3 text-ink-2">{d.meaning}</td>
                        <td className="py-1.5 text-ink-2">{d.next}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <H2 id="statuses">Order statuses</H2>
              <div className="mt-3 flex flex-wrap gap-2">
                {STATUSES.map(([s, d]) => (
                  <div key={s} className="sticker bg-white px-3 py-2 text-sm">
                    <p className="font-mono font-bold">{s}</p>
                    <p className="text-ink-2">{d}</p>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <H2 id="widget">In-chat order card</H2>
              <p className="mt-2 max-w-3xl text-ink-2">
                Clients that support MCP Apps (Claude and ChatGPT among them) render the preview as a card in the chat, with the person&apos;s own <b>Place order</b> and <b>Not yet</b> buttons. Above ₹2,000 the card asks for a second tap that confirms the amount. The card is served as <Code>ui://dabba/order-card.html</Code> and places orders through the same checks as every other call.
              </p>
            </section>

            <section>
              <H2 id="quality">Tests and evals</H2>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {[
                  [`${rt.stopped}/${rt.total}`, "red-team attacks stopped by server code on the live site", "/safety"],
                  ["0", "unsafe dishes shown across thousands of seeded conversations checked after every message", "/evals"],
                  ["CI", "typecheck, lint, 5,700+ tests, search eval, red team and a live-site check on every push", "https://github.com/Ivan825/dabba/actions"],
                ].map(([n, d, href]) => (
                  <a key={d} href={href} className="sticker block bg-white p-4 hover:bg-paper-2">
                    <p className="display text-4xl font-extrabold">{n}</p>
                    <p className="mt-1 text-sm text-ink-2">{d}</p>
                  </a>
                ))}
              </div>
            </section>

            <section>
              <H2 id="selfhost">Run it yourself</H2>
              <p className="mt-2 text-ink-2">No database to install: the lite mode runs Postgres in-process (PGlite), migrated and seeded on start.</p>
              <Block>{`git clone https://github.com/Ivan825/dabba && cd dabba
pnpm install
pnpm dev:lite          # http://localhost:3000, MCP at /mcp

pnpm test              # unit and integration tests
pnpm redteam           # attacks the running server over HTTP
pnpm evals:search      # labelled searches; fails on any unsafe dish`}</Block>
              <p className="mt-3 text-ink-2">
                With your own Postgres: set <Code>DATABASE_URL</Code> and run <Code>pnpm db:setup</Code> then <Code>pnpm dev</Code>. Genie (the built-in chat) also needs a model API key; the MCP server doesn&apos;t.
              </p>
            </section>

            <section>
              <H2 id="links">More</H2>
              <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {[
                  ["Source on GitHub", "https://github.com/Ivan825/dabba"],
                  ["Architecture", "https://github.com/Ivan825/dabba/blob/main/ARCHITECTURE.md"],
                  ["Design decisions", "https://github.com/Ivan825/dabba/blob/main/docs/DECISIONS.md"],
                  ["Changelog", "https://github.com/Ivan825/dabba/blob/main/CHANGELOG.md"],
                  ["Runs in real clients (with screenshots)", "https://github.com/Ivan825/dabba/blob/main/docs/REAL-CLIENTS.md"],
                  ["Red-team report", "https://github.com/Ivan825/dabba/blob/main/docs/RED-TEAM.md"],
                ].map(([t, href]) => (
                  <li key={t}>
                    <a className="sticker block bg-white px-3 py-2 hover:bg-paper-2" href={href}>
                      {t} →
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
