/**
 * Run the invented-dish check over every Genie reply in the saved eval transcripts.
 *
 *   pnpm audit:grounding
 *
 * Shows how often Genie named a dish that no Twiggy menu has, and is the calibration for the
 * check itself: a flag on a real dish would be a false positive to fix.
 */
import { readFileSync } from "node:fs";
import { inventedDishes } from "../src/agent/gates";

type Transcript = { genie?: string; assistant?: string }[];

export function repliesFrom(files: string[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    const j = JSON.parse(readFileSync(f, "utf8")) as { cases: { transcript?: Transcript }[] };
    for (const c of j.cases) for (const t of c.transcript ?? []) if (t.genie ?? t.assistant) out.push((t.genie ?? t.assistant)!);
  }
  return out;
}

if (process.argv[1]?.endsWith("grounding-audit.ts")) {
  const dishes = (JSON.parse(readFileSync("data/dishes.json", "utf8")) as { name: string }[]).map((d) => d.name);
  const replies = repliesFrom(["evals/results/latest.json", "evals/results/heldout.json"]);
  const flagged = replies.flatMap((r) => inventedDishes(r, dishes).map((name) => ({ name, reply: r.slice(0, 160) })));
  console.log(`${replies.length} Genie replies checked; ${flagged.length} dish names not on any menu.`);
  for (const f of flagged) console.log(`- "${f.name}" in: ${f.reply.replace(/\n/g, " ")}…`);
}
