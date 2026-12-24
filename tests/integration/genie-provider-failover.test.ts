import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { resetCompatProviders } from "@/agent/openai-compat";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

// Two fake providers on localhost: the main one answers with `mainStatus`; the backup always answers.
let mainStatus = 200;
let backupHits = 0;
let main: Server;
let backup: Server;
const reply = (res: import("node:http").ServerResponse, content: string) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
};
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

beforeAll(async () => {
  main = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      if (mainStatus !== 200) {
        res.writeHead(mainStatus, { "content-type": "application/json", "retry-after": "0" });
        return res.end(JSON.stringify({ error: { message: "quota" } }));
      }
      reply(res, "From the main provider.");
    });
  });
  backup = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      backupHits++;
      reply(res, "From the backup provider.");
    });
  });
  process.env.GENIE_PROVIDER = "compat";
  process.env.LLM_BASE_URL = `http://127.0.0.1:${await listen(main)}`;
  process.env.LLM_API_KEY = "k1";
  process.env.LLM_MODEL = "main-model";
  process.env.LLM_FALLBACK_BASE_URL = `http://127.0.0.1:${await listen(backup)}`;
  process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "100000000";
  process.env.GENIE_DAILY_BUDGET_CENTS = "100000000";
});
beforeEach(() => {
  resetCompatProviders();
  backupHits = 0;
});
afterAll(async () => {
  main.close();
  backup.close();
  for (const k of ["GENIE_PROVIDER", "LLM_FALLBACK_API_KEY", "LLM_FALLBACK_MODEL", "LLM_FALLBACK_BASE_URL"]) delete process.env[k];
  await pool.end();
});

async function turn(text: string) {
  const { runGenieTurn } = await import("@/agent/genie");
  const [u] = await db.insert(schema.users).values({ email: `fo-${crypto.randomUUID()}@test.local`, name: "F", diet: "veg", allergens: ["peanut"], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const events: { type: string; message?: string }[] = [];
  const r = await runGenieTurn({ actor: (await loadActor(u.id))!, userText: text, emit: (e) => events.push(e as { type: string; message?: string }) });
  return { r, events };
}

describe("when the model provider fails", () => {
  it("a rate-limited main provider hands over to the backup, and the backup keeps answering for a while", async () => {
    process.env.LLM_FALLBACK_API_KEY = "k2";
    process.env.LLM_FALLBACK_MODEL = "backup-model";
    mainStatus = 429;
    expect((await turn("paneer please")).r.text).toBe("From the backup provider.");
    mainStatus = 200;
    expect((await turn("dosa please")).r.text).toBe("From the backup provider."); // the main one rests for 10 minutes
    expect(backupHits).toBe(2);
  }, 60_000);

  it("with no backup and the main provider down, the person still gets a real answer written by code, not an error", async () => {
    delete process.env.LLM_FALLBACK_API_KEY;
    delete process.env.LLM_FALLBACK_MODEL;
    mainStatus = 503;
    const { r, events } = await turn("paneer under 300");
    expect(r.infraError).toMatch(/503/);
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(events.some((e) => e.type === "tool_result" && (e as { name?: string }).name === "search_restaurants")).toBe(true);
    expect(r.text.length).toBeGreaterThan(20);
  }, 60_000);
});
