import { CardHost } from "./host";

export const metadata = { title: "MCP Apps card preview" };

/** A tiny MCP Apps host: shows the Twiggy card exactly as Claude or ChatGPT would render it. */
export default function Page() {
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="display text-4xl font-extrabold">The Twiggy card, as an MCP Apps host shows it</h1>
      <p className="mt-2 text-ink-2">
        This page is a minimal MCP Apps host: it connects to <code>/mcp</code> as a throwaway user, builds a cart, and hands the preview to the card in a
        sandboxed iframe. The card&apos;s button calls <code>place_order</code> through the host, like it would inside Claude.
      </p>
      <CardHost />
    </main>
  );
}
