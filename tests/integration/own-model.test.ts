import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { resetCompatProviders } from "@/agent/openai-compat";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { decryptKey, encryptKey, ownModelFor, ownModelSummary, saveOwnModel } from "@/lib/own-model";

let ownStatus = 200;
const hits = { own: 0, shared: 0 };
let own: Server;
let shared: Server;
const answer = (res: import("node:http").ServerResponse, content: string) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
};
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));
let ownUrl = "";

beforeAll(async () => {
  own = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      hits.own++;
      if (ownStatus !== 200) {
        res.writeHead(ownStatus);
        return res.end("{}");
      }
      answer(res, "From your own key.");
    });
  });
  shared = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      hits.shared++;
      answer(res, "From the shared model.");
    });
  });
  ownUrl = `http://127.0.0.1:${await listen(own)}`;
  Object.assign(process.env, { DATA_KEY: "test-secret", GENIE_PROVIDER: "compat", LLM_BASE_URL: `http://127.0.0.1:${await listen(shared)}`, LLM_API_KEY: "k", LLM_MODEL: "shared", GENIE_SITE_DAILY_BUDGET_CENTS: "100000000", GENIE_DAILY_BUDGET_CENTS: "100000000" });
});
afterAll(async () => {
  own.close();
  shared.close();
  delete process.env.GENIE_PROVIDER;
  await pool.end();
});

describe("the person's own model key", () => {
  it("is stored encrypted, never shown back, and unreadable with another secret", async () => {
    const sealed = encryptKey("sk-test-1234567890");
    expect(sealed).not.toContain("sk-test");
    expect(decryptKey(sealed)).toBe("sk-test-1234567890");
    process.env.DATA_KEY = "another-secret";
    expect(decryptKey(sealed)).toBeNull();
    process.env.DATA_KEY = "test-secret";
  });

  it("runs the person's Genie turns, and if it fails the shared model answers", async () => {
    const [u] = await db.insert(schema.users).values({ email: `own-${crypto.randomUUID()}@test.local`, name: "O", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    await saveOwnModel(u.id, { key: "my-own-key-abcd", model: "mine", baseUrl: ownUrl });
    expect(await ownModelSummary(u.id)).toEqual({ model: "mine", baseUrl: ownUrl, last4: "abcd" });
    expect((await ownModelFor(u.id))?.key).toBe("my-own-key-abcd");
    const { runGenieTurn } = await import("@/agent/genie");
    resetCompatProviders();
    const r1 = await runGenieTurn({ actor: (await loadActor(u.id))!, userText: "hello" });
    expect(r1.text).toBe("From your own key.");
    ownStatus = 401; // a wrong or expired key
    const r2 = await runGenieTurn({ actor: (await loadActor(u.id))!, userText: "hello again" });
    expect(r2.text).toBe("From the shared model.");
    expect(hits.own).toBeGreaterThanOrEqual(2);
  }, 60_000);
});
