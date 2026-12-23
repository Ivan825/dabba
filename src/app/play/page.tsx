import { Arcade } from "@/components/games/arcade";
import { SiteFooter, SiteNav } from "@/components/site-nav";

export const metadata = { title: "Play" };

export default function Play() {
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">While your dabba travels</h1>
        <p className="mt-2 text-ink-2">Three quick games from a dabbawala&apos;s day. Best scores stay in this browser.</p>
        <div className="sticker mt-6 bg-white p-5">
          <Arcade />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
