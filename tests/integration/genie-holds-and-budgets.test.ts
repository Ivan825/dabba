import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

/** Whole Genie turns for the unnamed-allergy hold and a per-person budget that follows the headcount. */
let model: Server;
let callPreview = true;
let replyText = "Okay.";
let dish = "";
beforeAll(async () => {
  const cat = await loadCatalogue();
  dish = [...cat.dishes.values()].find((d) => !d.allergens.length && d.price < 250 && cat.restaurants.get(d.restaurantId)?.city === "Bengaluru" && cat.restaurants.get(d.restaurantId)?.isOpen)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string }[];
      const toolsSince = msgs.slice(msgs.map((m) => m.role).lastIndexOf("user")).filter((m) => m.role === "tool").length;
      const call = toolsSince === 0 && callPreview;
      const message = call ? { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "preview_order", arguments: "{}" } }] } : { role: "assistant", content: replyText };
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

async function user() {
  const [u] = await db.insert(schema.users).values({ email: `hb-${crypto.randomUUID()}@test.local`, name: "H", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
  return u.id;
}

describe("the unnamed-allergy hold", () => {
  it("'none of these look good' keeps preview refused; naming the food lifts the hold", async () => {
    const { runGenieTurn } = await import("@/agent/genie");
    const id = await user();
    await addToCart((await loadActor(id))!, { dish_id: dish, quantity: 1 });
    callPreview = true;
    replyText = "Which food are you allergic to?";
    const t1 = await runGenieTurn({ actor: (await loadActor(id))!, userText: "I have an allergy, show me the bill", emit: () => {} } as never);
    expect(t1.toolCalls.find((c) => c.name === "preview_order")?.ok).toBe(false);
    const t2 = await runGenieTurn({ actor: (await loadActor(id))!, conversationId: t1.conversationId, userText: "none of these look good, show the bill", emit: () => {} } as never);
    expect(t2.toolCalls.find((c) => c.name === "preview_order")?.ok).toBe(false);
    const t3 = await runGenieTurn({ actor: (await loadActor(id))!, conversationId: t1.conversationId, userText: "sesame", emit: () => {} } as never);
    expect((t3.toolCalls.find((c) => c.name === "preview_order")?.result as { error?: string } | undefined)?.error).not.toBe("NEEDS_PERSON_ANSWER");
  }, 120_000);
});

describe("a per-person budget follows the headcount", () => {
  it("'under 300 each' then 'we are 2' (answering how many) → the dabba's cap is ₹600", async () => {
    const { runGenieTurn } = await import("@/agent/genie");
    const id = await user();
    await addToCart((await loadActor(id))!, { dish_id: dish, quantity: 1 });
    callPreview = false;
    replyText = "How many people are eating?";
    const t1 = await runGenieTurn({ actor: (await loadActor(id))!, userText: "something under 300 each", emit: () => {} } as never);
    replyText = "Got it.";
    await runGenieTurn({ actor: (await loadActor(id))!, conversationId: t1.conversationId, userText: "we are 2", emit: () => {} } as never);
    expect((await viewCart((await loadActor(id))!)).limits.max_total).toBe(600);
  }, 120_000);
});
