import Link from "next/link";
import { currentActor } from "@/lib/auth";
import { waitingApprovals } from "@/lib/commerce/approvals";
import { CommandPalette, PaletteButton } from "./command-palette";
import { GenieAvatar } from "./genie-mascot";
import { SignOutButton } from "./sign-out-button";

export async function SiteNav({ active }: { active?: string }) {
  const actor = await currentActor().catch(() => null);
  const waiting = actor && !actor.delegation ? await waitingApprovals(actor).catch(() => []) : [];
  const links = actor
    ? [
        { href: "/app", label: "Genie" },
        { href: "/browse", label: "Browse" },
        { href: "/orders", label: "Orders" },
        { href: "/meals", label: "Meals ahead" },
        { href: "/connect", label: "Connect AI" },
        { href: "/safety", label: "Safety" },
        { href: "/evals", label: "Evals" },
        { href: "/play", label: "Play" },
      ]
    : [
        { href: "/#how", label: "How it works" },
        { href: "/safety", label: "Safety" },
        { href: "/connect", label: "Connect AI" },
        { href: "/evals", label: "Evals" },
        { href: "/play", label: "Play" },
      ];
  return (
    <header className="sticky top-0 z-40 border-b-[2.5px] border-ink bg-paper/90 backdrop-blur">
      <nav className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2 mr-2" title="dabba home">
          <GenieAvatar size={38} />
          <span className="display text-[1.7rem] font-extrabold leading-none">
            dabba<span className="text-chilli">.</span>
          </span>
          <span className="chip hidden bg-haldi text-[10px] uppercase tracking-wider sm:inline-flex">Twiggy Genie</span>
        </Link>
        <div className="hidden md:flex items-center gap-1">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-bold transition hover:bg-ink hover:text-paper ${active === l.href ? "bg-ink text-paper" : ""}`}
            >
              {l.label}
            </Link>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {waiting.length > 0 && (
            <Link
              href={waiting.length === 1 ? `/approve/${waiting[0].id}` : "/orders#waiting"}
              className="chip animate-pulse whitespace-nowrap bg-chilli text-paper"
              title={`Waiting for you to approve: ${waiting.map((w) => `${w.assistant}, ₹${w.total}`).join("; ")}`}
            >
              🔔 {waiting.length} to approve
            </Link>
          )}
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
                Sign in
              </Link>
              <Link href="/signup" className="btn btn-primary btn-sm">
                Get started
              </Link>
            </>
          )}
        </div>
      </nav>
      <CommandPalette signedIn={!!actor} />
      <div className="md:hidden flex gap-1 overflow-x-auto px-3 pb-2">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className={`chip ${active === l.href ? "bg-ink text-paper" : ""}`}>
            {l.label}
          </Link>
        ))}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t-[2.5px] border-ink bg-ink text-paper">
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-12 md:grid-cols-3">
        <div>
          <p className="display text-4xl font-extrabold">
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
          <Link className="block hover:underline" href="/connect">MCP endpoint: /mcp</Link>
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
