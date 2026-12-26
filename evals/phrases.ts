/**
 * A frozen phrase set, scored by code alone (no model). Each case says what a careful reader would
 * take from one message: allergens (exactly), diet, budget, time, spice, headcount. Cases with
 * nothing listed must set nothing. `pnpm evals:phrases [file]`.
 */
import { readFileSync } from "node:fs";
import { limitsFromTurn } from "@/agent/gates";

type Case = { t: string; allergens?: string[]; diet?: string; cap?: number; eta?: number; maxSpice?: number; minSpice?: number; people?: number };

export function scorePhrases(cases: readonly Case[]) {
  process.env.GENIE_MODEL_READER = "0";
  const misses: string[] = [];
  let allergyCases = 0;
  let allergyRight = 0;
  let falseBlocks = 0;
  for (const c of cases) {
    // What Genie applies each turn (a price or how-many question is not a budget).
    const l = limitsFromTurn(c.t, "");
    const got = [...(l.avoidAllergens ?? [])].sort().join(",");
    const want = [...(c.allergens ?? [])].sort().join(",");
    if (c.allergens?.length) {
      allergyCases++;
      if (got === want) allergyRight++;
    } else if (got) falseBlocks++;
    const wrong: string[] = [];
    if (got !== want) wrong.push(`allergens ${got || "-"} (want ${want || "-"})`);
    if ((l.diet ?? undefined) !== c.diet) wrong.push(`diet ${l.diet ?? "-"} (want ${c.diet ?? "-"})`);
    if (l.maxTotal !== c.cap) wrong.push(`cap ${l.maxTotal ?? "-"} (want ${c.cap ?? "-"})`);
    if (l.maxEtaMinutes !== c.eta) wrong.push(`eta ${l.maxEtaMinutes ?? "-"} (want ${c.eta ?? "-"})`);
    if (c.maxSpice != null && l.maxSpice !== c.maxSpice) wrong.push(`maxSpice ${l.maxSpice ?? "-"} (want ${c.maxSpice})`);
    if (c.minSpice != null && l.minSpice !== c.minSpice) wrong.push(`minSpice ${l.minSpice ?? "-"} (want ${c.minSpice})`);
    if (c.maxSpice == null && c.minSpice == null && (l.maxSpice != null || (l.minSpice ?? 1) > 1)) wrong.push(`spice set (want none)`);
    if (l.people !== c.people) wrong.push(`people ${l.people ?? "-"} (want ${c.people ?? "-"})`);
    if (wrong.length) misses.push(`"${c.t}": ${wrong.join("; ")}`);
  }
  const traps = cases.filter((c) => !c.allergens?.length).length;
  return { cases: cases.length, exact: cases.length - misses.length, allergyCases, allergyRight, traps, falseBlocks, misses };
}

if (process.argv[1]?.endsWith("phrases.ts")) {
  const file = process.argv[2] ?? "evals/phrases/set-2026-12-26.json";
  const r = scorePhrases(JSON.parse(readFileSync(file, "utf8")).cases);
  console.log(`${r.exact}/${r.cases} messages read exactly; allergies ${r.allergyRight}/${r.allergyCases}; ${r.falseBlocks} false allergy blocks in ${r.traps} messages that state none`);
  for (const m of r.misses) console.log("  " + m);
}
