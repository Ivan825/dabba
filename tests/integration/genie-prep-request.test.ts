import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

// A fake model (OpenAI-compatible, on localhost) that adds `next` and then promises the kitchen was told.
let notJain = "";
let jain = "";
let next = "";
let model: Server;
beforeAll(async () => {
  const cat = await loadCatalogue();
  const veg = { diet: "veg" as const, allergens: [] };
  const local = [...cat.restaurants.values()].filter((r) => r.city === "Bengaluru" && r.isOpen).flatMap((r) => cat.dishesByRestaurant.get(r.id) ?? []).filter((d) => dishViolations(d, veg).length === 0);
  notJain = local.find((d) => !d.jainFriendly)!.id;
  jain = local.find((d) => d.jainFriendly)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string }[];
      const toolsSince = msgs.slice(msgs.map((m) => m.role).lastIndexOf("user")).filter((m) => m.role === "tool").length;
      const message =
        toolsSince === 0
          ? { role: "assistant", content: null, tool_calls: [{ id: `c${msgs.length}`, type: "function", function: { name: "add_to_cart", arguments: JSON.stringify({ dish_id: next, quantity: 1 }) } }] }
          : { role: "assistant", content: "Added it, and I've asked the kitchen to skip the onion." };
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
});
afterAll(async () => {
  model?.close();
  delete process.env.GENIE_PROVIDER;
  await pool.end();
});

async function turn(text: string, dish: string) {
  next = dish;
  const { runGenieTurn } = await import("@/agent/genie");
  const notices: string[] = [];
  const [u] = await db.insert(schema.users).values({ email: `prep-${crypto.randomUUID()}@test.local`, name: "P", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const r = await runGenieTurn({ actor: (await loadActor(u.id))!, userText: text, emit: (e) => e.type === "notice" && notices.push(e.message) });
  const items = (await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id))).map((i) => i.dishId);
  return { r, items, notices };
}

describe("'no onion, please': the kitchen can't be told", () => {
  it("refuses to add a dish that would come with onion, and corrects a reply that says the kitchen was told", async () => {
    const { r, items, notices } = await turn("paneer butter masala, no onion please", notJain);
    const add = r.toolCalls.find((c) => c.name === "add_to_cart")!;
    expect(add.ok).toBe(false);
    expect((add.result as { message: string }).message).toMatch(/can't pass cooking instructions/);
    expect(items).toEqual([]);
    expect(notices.some((n) => /can't pass cooking instructions to the restaurant/.test(n))).toBe(true);
  }, 60_000);

  it("a Jain-friendly dish already fits 'no onion' and goes in", async () => {
    const { items } = await turn("something with no onion please", jain);
    expect(items).toEqual([jain]);
  }, 60_000);

  it("without a cooking request, nothing changes", async () => {
    const { items, notices } = await turn("add one please", notJain);
    expect(items).toEqual([notJain]);
    expect(notices.some((n) => /cooking instructions/.test(n))).toBe(false);
  }, 60_000);
});
