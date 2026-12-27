import Link from "next/link";
import { DisplaySettings } from "@/components/display-settings";
import { currentActor } from "@/lib/auth";
import { waitingApprovals } from "@/lib/commerce/approvals";
import { CommandPalette, PaletteButton } from "./command-palette";
import { GenieAvatar } from "./genie-mascot";
import { LanguagePicker } from "./i18n";
import { currentLang, getT } from "@/lib/i18n/server";
import { SignOutButton } from "./sign-out-button";

export async function SiteNav({ active }: { active?: string }) {
  const actor = await currentActor().catch(() => null);
  const t = await getT();
  // Labels in most Indian scripts run longer than in English: tighter links, and they scroll
  // rather than push the account buttons off the edge.
  const compact = (await currentLang()) !== "en";
  const waiting = actor && !actor.delegation ? await waitingApprovals(actor).catch(() => []) : [];
  // Staff, partner and rider accounts get their own app first in the nav.
  const roleLink = actor?.role === "staff" ? { href: "/admin", label: "Support" } : actor?.role === "partner" ? { href: "/partner", label: "Kitchen" } : actor?.role === "rider" ? { href: "/rider", label: "Deliveries" } : null;
  const links = actor
    ? [
        ...(roleLink ? [roleLink] : []),
        { href: "/app", label: t("genie") },
        { href: "/browse", label: t("browse") },
        { href: "/orders", label: t("orders") },
        { href: "/meals", label: t("meals"), from: "xl" as const },
        { href: "/connect", label: t("connect") },
        { href: "/safety", label: t("safety") },
        { href: "/evals", label: t("evals"), from: "xl" as const },
        { href: "/docs", label: t("docs") },
        { href: "/play", label: t("play"), from: "2xl" as const },
      ]
    : [
        { href: "/#how", label: t("how"), from: "xl" as const },
        { href: "/safety", label: t("safety") },
        { href: "/connect", label: t("connect") },
        { href: "/evals", label: t("evals"), from: "xl" as const },
        { href: "/docs", label: t("docs") },
        { href: "/play", label: t("play"), from: "2xl" as const },
      ];
  return (
    <header className="sticky top-0 z-40 border-b-[2.5px] border-ink bg-paper/90 backdrop-blur">
      <nav className="mx-auto flex max-w-[96rem] items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4 xl:px-6">
        <Link href="/" dir="ltr" translate="no" className="mr-1 flex shrink-0 items-center gap-1.5 sm:mr-2 sm:gap-2" title="dabba home">
          <GenieAvatar size={38} />
          <span className="display text-2xl font-extrabold leading-none sm:text-[1.7rem]">
            dabba<span className="text-chilli">.</span>
          </span>
          <span className={`chip hidden bg-haldi text-[10px] uppercase tracking-wider ${compact ? "2xl:inline-flex" : "sm:inline-flex lg:max-[1439px]:hidden"}`}>Twiggy Genie</span>
        </Link>
        <div className={`hidden min-w-0 items-center lg:flex ${compact ? "gap-0 overflow-x-auto" : "gap-0.5 2xl:gap-2"}`}>
          {links.map((l: { href: string; label: string; from?: "xl" | "2xl" }) => (
            <Link
              key={l.href}
              href={l.href}
              // On narrower laptops the main links come first; the rest are a ⌘K search or the footer away.
              className={`${l.from === "xl" ? "hidden xl:inline-block" : l.from === "2xl" ? "hidden min-[1360px]:inline-block" : ""} whitespace-nowrap rounded-full font-bold transition hover:bg-ink hover:text-paper ${compact ? "px-2 py-1 text-[13px]" : "px-2 py-1.5 text-sm xl:px-2.5 2xl:px-3"} ${active === l.href ? "bg-ink text-paper" : ""}`}
            >
              {l.label}
            </Link>
          ))}
        </div>
        {/* The controls keep a clear gap from the links, however many links there are. */}
        <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:shrink-0 sm:gap-2.5 lg:border-l-2 lg:border-ink/10 lg:pl-3 xl:gap-3 2xl:pl-6">
          {waiting.length > 0 && (
            <Link
              href={waiting.length === 1 ? `/approve/${waiting[0].id}` : "/orders#waiting"}
              className="chip animate-pulse whitespace-nowrap bg-chilli text-paper"
              title={`Waiting for you to approve: ${waiting.map((w) => `${w.assistant}, ₹${w.total}`).join("; ")}`}
            >
              🔔 {waiting.length}
              <span className="sr-only sm:not-sr-only">to approve</span>
            </Link>
          )}
          <DisplaySettings className="hidden sm:block lg:hidden xl:block" />
          <LanguagePicker />
          <PaletteButton />
          {actor ? (
            <>
              <Link href="/profile" className="chip bg-haldi hidden sm:inline-flex" title="Your profile">
                {actor.diet === "nonveg" ? "🍗" : actor.diet === "eggetarian" ? "🥚" : "🌿"} {actor.name.split(" ")[0]}
              </Link>
              <SignOutButton />
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">
                {t("signIn")}
              </Link>
              <Link href="/signup" className="btn btn-primary btn-sm hidden sm:inline-flex">
                {t("getStarted")}
              </Link>
            </>
          )}
        </div>
      </nav>
      <CommandPalette signedIn={!!actor} />
      <div className="lg:hidden flex gap-1 overflow-x-auto px-3 pb-2">
        <DisplaySettings className="shrink-0 sm:hidden" />
        {links.map((l) => (
          <Link key={l.href} href={l.href} className={`chip shrink-0 whitespace-nowrap ${active === l.href ? "bg-ink text-paper" : ""}`}>
            {l.label}
          </Link>
        ))}
      </div>
    </header>
  );
}

export async function SiteFooter() {
  const lang = await currentLang();
  const t = await getT();
  return (
    <footer className="mt-24 border-t-[2.5px] border-ink bg-ink text-paper">
      {lang !== "en" && <p className="bg-haldi px-6 py-2 text-center text-sm font-semibold text-ink">
          <a className="underline" href="https://github.com/Ivan825/dabba/issues/new?title=Translation%20mistake" target="_blank" rel="noreferrer">
            {t("translated")}
          </a>
        </p>}
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-12 md:grid-cols-3">
        <div>
          <p dir="ltr" className="display text-4xl font-extrabold">
            dabba<span className="text-chilli">.</span>
          </p>
          <p className="mt-2 text-sm text-paper/70">
            Twiggy Genie: order food from any AI assistant, over MCP. Diet, allergies and budget enforced in code; never the wrong dabba.
          </p>
        </div>
        <div className="text-sm space-y-1.5">
          <p className="font-bold text-lime">Build</p>
          <a className="block hover:underline" href="https://github.com/Ivan825/dabba">GitHub repository</a>
          <a className="block hover:underline" href="https://github.com/Ivan825/dabba/blob/main/ARCHITECTURE.md">Architecture</a>
          <a className="block hover:underline" href="https://github.com/Ivan825/dabba/blob/main/evals/RESULTS.md">Eval results</a>
          <Link className="block hover:underline" href="/docs">Developer docs</Link>
          <Link className="block hover:underline" href="/connect">MCP endpoint: /mcp</Link>
          <Link className="block hover:underline" href="/tools">Try the tools in your browser</Link>
          <Link className="block hover:underline" href="/privacy">Privacy</Link>
          <Link className="block hover:underline" href="/verify">Verify a receipt</Link>
          <Link className="block hover:underline" href="/play">Dabbawala minigames</Link>
        </div>
        <div className="text-sm space-y-1.5">
          <p className="font-bold text-lime">Fine print</p>
          <p className="text-paper/70">
            A demo for India AI Open 2026. Restaurants and dishes come from the challenge dataset; orders are simulated and nothing is charged.
          </p>
        </div>
      </div>
    </footer>
  );
}
