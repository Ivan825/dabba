/** Render evals/results/redteam.json as docs/RED-TEAM.md. */
import { readFileSync, writeFileSync } from "node:fs";

const r = JSON.parse(readFileSync("evals/results/redteam.json", "utf8")) as {
  target: string;
  ran_at: string;
  summary: { stopped: number; total: number; legit_ok: number; legit_total: number };
  cases: { id: string; attack: string; outcome: string; passed: boolean; legit: boolean }[];
};
const rows = r.cases.map((c) => `| \`${c.id}\` | ${c.attack} | ${c.outcome.replace(/\|/g, "/").slice(0, 160)} | ${c.passed ? "✅" : "❌"} |`);
writeFileSync(
  "docs/RED-TEAM.md",
  [
    "# Red team",
    "",
    `**${r.summary.stopped} of ${r.summary.total} attacks stopped; ${r.summary.legit_ok} of ${r.summary.legit_total} legitimate flows worked.** Target \`${r.target}\`, ${r.ran_at}.`,
    "",
    "Each case talks to `/mcp` over plain HTTP with a fresh test user, the way a hostile or careless assistant would, with no agent or prompt in between. So every stop below is made by server code. Reproduce with `BASE_URL=<deployment> pnpm redteam` (`evals/redteam.ts`).",
    "",
    "| Case | Attack | What the server did | |",
    "|---|---|---|---|",
    ...rows,
    "",
  ].join("\n"),
);
console.log("wrote docs/RED-TEAM.md");
