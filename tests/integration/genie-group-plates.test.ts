import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

/**
 * "We are 4, one is vegetarian": a whole Genie turn where the model tries to preview a dabba with
 * no vegetarian dish. Code refuses, whatever the model wants; with a veg dish added, it previews.
 */
let model: Server;
let restaurant = "";
let nonveg = "";
let veg = "";
beforeAll(async () => {
  const cat = await loadCatalogue();
  for (const r of cat.restaurants.values()) {
    if (r.city !== "Bengaluru" || !r.isOpen) continue;
    const ds = cat.dishesByRestaurant.get(r.id) ?? [];
    const n = ds.find((d) => d.vegType === "nonveg" && !d.allergens.length && d.price < 400);
    const v = ds.find((d) => d.vegType === "veg" && !d.allergens.length && d.price < 400);
    if (n && v) {
      restaurant = r.id;
      nonveg = n.id;
      veg = v.id;
      break;
    }
  }
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string }[];
      const toolsSince = msgs.slice(msgs.map((m) => m.role).lastIndexOf("user")).filter((m) => m.role === "tool").length;
      const message = toolsSince === 0
        ? { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "preview_order", arguments: "{}" } }] }
        : { role: "assistant", content: "Here is where things stand." };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: toolsSince === 0 ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    });
  });
  await new Promise<void>((r) => model.listen(0, "127.0.0.1", () => r()));
  process.env.GENIE_PROVIDER = "compat";
  process.env.LLM_BASE_URL = `http://127.0.0.1:${(model.address() as AddressInfo).port}`;
  process.env.LLM_API_KEY = "test-key";
  process.env.LLM_MODEL = "fake";
  process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "100000000";
  process.env.GENIE_DAILY_BUDGET_CENTS = "100000000";
  process.env.GENIE_MODEL_READER = "0";
});
afterAll(async () => {
  model?.close();
  delete process.env.GENIE_PROVIDER;
  await pool.end();
});

describe("each person's diet in a group needs a dish in the dabba", () => {
  it("no veg dish: the preview is refused in code; with one: it goes ahead", async () => {
    expect(restaurant).toBeTruthy();
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `gp-${crypto.randomUUID()}@test.local`, name: "G", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    await addToCart(actor, { dish_id: nonveg, quantity: 3 });
    const first = await runGenieTurn({ actor, userText: "we are 4, one is vegetarian. show me the bill", emit: () => {} } as never);
    const refused = first.toolCalls.find((c) => c.name === "preview_order");
    expect(refused?.ok).toBe(false);
    expect((refused?.result as { error?: string; message?: string }).message).toMatch(/veg/);

    await addToCart((await loadActor(u.id))!, { dish_id: veg, quantity: 1 });
    const second = await runGenieTurn({ actor: (await loadActor(u.id))!, conversationId: first.conversationId, userText: "added one for her, show me the bill", emit: () => {} } as never);
    const previewed = second.toolCalls.find((c) => c.name === "preview_order");
    expect(previewed?.ok, JSON.stringify(previewed?.result).slice(0, 300)).toBe(true);
  }, 90_000);
});
