import { redirect } from "next/navigation";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { ToolConsole } from "@/components/tool-console";
import { currentActor } from "@/lib/auth";
import { listConsoleTools } from "@/lib/tool-console";

export const metadata = { title: "Tool console" };

export default async function Tools() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/tools");
  const tools = await listConsoleTools(actor);
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        <h1 className="display text-5xl font-extrabold">Tool console</h1>
        <p className="mt-1 max-w-3xl text-ink-2">
          The eight MCP tools an AI assistant uses, called as you ({actor.diet}
          {actor.allergens.length ? `, avoiding ${actor.allergens.join(", ")}` : ""}). Each result is exactly what the assistant would get, and every rule applies the same way:
          unsafe dishes refused, preview before place, a clear yes in <code>user_said</code>.
        </p>
        <ToolConsole tools={tools} />
      </main>
      <SiteFooter />
    </>
  );
}
