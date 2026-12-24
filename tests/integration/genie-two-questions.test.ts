import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

// A fake model: on "one please" it adds and previews, then asks two things; on any yes it places.
let dishId = "";
let model: Server;
beforeAll(async () => {
  const cat = await loadCatalogue();
  dishId = [...cat.restaurants.values()]
    .filter((r) => r.city === "Bengaluru" && r.isOpen)
    .flatMap((r) => cat.dishesByRestaurant.get(r.id) ?? [])
    .find((d) => dishViolations(d, { diet: "veg", allergens: [] }).length === 0 && d.price < 400)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string; content: string | null }[];
      const lastUser = msgs.map((m) => m.role).lastIndexOf("user");
      const said = String(msgs[lastUser].content ?? "").toLowerCase();
      const toolsSince = msgs.slice(lastUser).filter((m) => m.role === "tool").length;
      const call = (name: string, args: unknown) => ({ role: "assistant", content: null, tool_calls: [{ id: `c${msgs.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
      let message: unknown = { role: "assistant", content: "Done." };
      if (said.includes("one please")) {
        message = toolsSince === 0 ? call("add_to_cart", { dish_id: dishId }) : toolsSince === 1 ? call("preview_order", {}) : { role: "assistant", content: "That's ₹300. Shall I place it? Want a lassi too?" };
      } else if (said.startsWith("yes") && toolsSince === 0) {
        const id = msgs.map((m) => String(m.content ?? "").match(/"confirmation_id":"(cnf_[^"]+)"/)?.[1]).filter(Boolean).pop();
        message = call("place_order", { confirmation_id: id, user_said: said });
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: (message as { tool_calls?: unknown }).tool_calls ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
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

describe("'Shall I place it? Want a lassi too?' then 'yes'", () => {
  it("a bare yes orders nothing; 'yes, place it' does", async () => {
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `twoq-${crypto.randomUUID()}@test.local`, name: "Q", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const t1 = await runGenieTurn({ actor, userText: "one please" });
    const t2 = await runGenieTurn({ actor, conversationId: t1.conversationId, userText: "yes" });
    expect(t2.placedOrderId).toBeUndefined();
    expect(await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id))).toEqual([]);
    const t3 = await runGenieTurn({ actor, conversationId: t2.conversationId, userText: "yes, place it" });
    expect(t3.placedOrderId).toBeDefined();
  }, 90_000);
});
