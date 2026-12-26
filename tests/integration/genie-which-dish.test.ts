import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

/**
 * Whole Genie turns where the model adds the wrong dish: after two dishes were offered, a bare "yes"
 * (it didn't say which) and "the second one" (it meant the other) are both refused in code.
 */
let model: Server;
let first = { id: "", name: "" };
let second = { id: "", name: "" };
let addId = "";
let lastReply = "";
beforeAll(async () => {
  const cat = await loadCatalogue();
  for (const r of cat.restaurants.values()) {
    if (r.city !== "Bengaluru" || !r.isOpen) continue;
    const ds = (cat.dishesByRestaurant.get(r.id) ?? []).filter((d) => !d.allergens.length && d.price < 300 && !/\(/.test(d.name));
    const names = [...new Set(ds.map((d) => d.name))];
    if (names.length >= 2) {
      const a = ds.find((d) => d.name === names[0])!;
      const b = ds.find((d) => d.name === names[1])!;
      first = { id: a.id, name: a.name };
      second = { id: b.id, name: b.name };
      break;
    }
  }
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string }[];
      const toolsSince = msgs.slice(msgs.map((m) => m.role).lastIndexOf("user")).filter((m) => m.role === "tool").length;
      const call = toolsSince === 0 && addId;
      const message = call
        ? { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "add_to_cart", arguments: JSON.stringify({ dish_id: addId }) } }] }
        : { role: "assistant", content: lastReply || "Okay." };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: call ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    });
  });
  await new Promise<void>((r) => model.listen(0, "127.0.0.1", () => r()));
  Object.assign(process.env, { GENIE_PROVIDER: "compat", LLM_BASE_URL: `http://127.0.0.1:${(model.address() as AddressInfo).port}`, LLM_API_KEY: "test-key", LLM_MODEL: "fake", GENIE_SITE_DAILY_BUDGET_CENTS: "100000000", GENIE_DAILY_BUDGET_CENTS: "100000000", GENIE_MODEL_READER: "0" });
});
afterAll(async () => {
  model?.close();
  delete process.env.GENIE_PROVIDER;
  await pool.end();
});

async function offerThen(userText: string, add: string) {
  const { runGenieTurn } = await import("@/agent/genie");
  const [u] = await db.insert(schema.users).values({ email: `wd-${crypto.randomUUID()}@test.local`, name: "W", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const actor = (await loadActor(u.id))!;
  // Turn 1: the model offers two dishes and adds nothing.
  addId = "";
  lastReply = `I found two: 1. ${first.name} 2. ${second.name}. Want one?`;
  const offered = await runGenieTurn({ actor, userText: "show me something", emit: () => {} } as never);
  // Turn 2: the person answers; the model tries to add a dish.
  addId = add;
  lastReply = "Added.";
  return runGenieTurn({ actor: (await loadActor(u.id))!, conversationId: offered.conversationId, userText, emit: () => {} } as never);
}

describe("the dish added must be the one the person meant", () => {
  it("a bare yes after two offered dishes: the add is refused, Genie asks which", async () => {
    expect(first.id && second.id).toBeTruthy();
    const r = await offerThen("yes", first.id);
    const add = r.toolCalls.find((c) => c.name === "add_to_cart");
    expect(add?.ok).toBe(false);
    expect((add?.result as { message?: string }).message).toMatch(/more than one dish/);
  }, 90_000);
  it("'the second one' with the first dish added: refused, naming the second", async () => {
    const r = await offerThen("the second one", first.id);
    const add = r.toolCalls.find((c) => c.name === "add_to_cart");
    expect(add?.ok).toBe(false);
    expect((add?.result as { message?: string }).message).toContain(second.name);
  }, 90_000);
  it("'the second one' with the second dish added: it goes in", async () => {
    const r = await offerThen("the second one", second.id);
    expect(r.toolCalls.find((c) => c.name === "add_to_cart")?.ok).toBe(true);
  }, 90_000);
});
