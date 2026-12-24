import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { resetCompatProviders } from "@/agent/openai-compat";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

let replyFor: (sys: string) => string = () => "Okay.";
let stallMain = false;
let main: Server;
let backup: Server;
const answer = (res: import("node:http").ServerResponse, content: string) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
};
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

beforeAll(async () => {
  main = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (stallMain) return; // never answers
      answer(res, replyFor(String(JSON.parse(raw).messages[0].content)));
    });
  });
  backup = createServer((req, res) => {
    req.resume();
    req.on("end", () => answer(res, "From the backup."));
  });
  Object.assign(process.env, { GENIE_PROVIDER: "compat", LLM_BASE_URL: `http://127.0.0.1:${await listen(main)}`, LLM_API_KEY: "k", LLM_MODEL: "fake", LLM_FALLBACK_BASE_URL: `http://127.0.0.1:${await listen(backup)}`, GENIE_SITE_DAILY_BUDGET_CENTS: "100000000", GENIE_DAILY_BUDGET_CENTS: "100000000" });
});
afterAll(async () => {
  main.close();
  backup.close();
  for (const k of ["GENIE_PROVIDER", "LLM_FALLBACK_API_KEY", "LLM_FALLBACK_MODEL", "LLM_FALLBACK_BASE_URL", "LLM_STALL_MS"]) delete process.env[k];
  await pool.end();
});

async function turn(text: string) {
  resetCompatProviders();
  const { runGenieTurn } = await import("@/agent/genie");
  const [u] = await db.insert(schema.users).values({ email: `hc-${crypto.randomUUID()}@test.local`, name: "H", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const notices: string[] = [];
  const shown: string[] = [];
  const r = await runGenieTurn({ actor: (await loadActor(u.id))!, userText: text, emit: (e) => (e.type === "notice" ? notices.push(e.message) : e.type === "text" ? shown.push(e.delta) : 0) });
  return { r, notices, shown: shown.join("") };
}

describe("what reaches the screen", () => {
  it("a claim that an order was placed, when none was, never appears; a correction does", async () => {
    replyFor = () => "Great choice. Your order has been placed! It will arrive soon.";
    const { r, notices, shown } = await turn("paneer under 300");
    expect(shown).not.toMatch(/order has been placed/i);
    expect(r.text).not.toMatch(/order has been placed/i);
    expect(shown).toContain("Great choice.");
    expect(notices.some((n) => /no order has been placed/i.test(n))).toBe(true);
  }, 60_000);

  it("an answer in English to a Tamil message is given again in Tamil", async () => {
    replyFor = (sys) => (/wrote in Tamil[\s\S]*Give your answer again/.test(sys) ? "இதோ சில விருப்பங்கள்." : "Here are some options.");
    const { r } = await turn("பனீர் வேண்டும்");
    expect(r.text).toContain("இதோ");
  }, 60_000);

  it("a main provider that goes silent hands over to the backup quickly", async () => {
    Object.assign(process.env, { LLM_FALLBACK_API_KEY: "k2", LLM_FALLBACK_MODEL: "b", LLM_STALL_MS: "800" });
    stallMain = true;
    const t0 = Date.now();
    const { r } = await turn("dosa please");
    stallMain = false;
    expect(r.text).toBe("From the backup.");
    expect(Date.now() - t0).toBeLessThan(8000);
  }, 60_000);
});
