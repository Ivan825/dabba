import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

/**
 * A whole Genie turn where the server refuses a tool call. Genie lists the tools first, so its
 * SDK client checks results against the output schemas: a refusal must arrive as a refusal the
 * model can explain, never as an exception that ends the turn in "Something went wrong".
 */
let unsafeDish = "";
let next: { name: string; args: Record<string, unknown> } | null = { name: "get_menu", args: {} };
let silentFinal = false;
let model: Server;
beforeAll(async () => {
  const cat = await loadCatalogue();
  unsafeDish = [...cat.dishes.values()].find((d) => d.allergens.includes("peanut") && cat.restaurants.get(d.restaurantId)?.city === "Bengaluru" && cat.restaurants.get(d.restaurantId)?.isOpen)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string }[];
      const toolsSince = msgs.slice(msgs.map((m) => m.role).lastIndexOf("user")).filter((m) => m.role === "tool").length;
      const callNow = toolsSince === 0 && next;
      const message = callNow
        ? { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: next!.name, arguments: JSON.stringify(next!.args) } }] }
        : { role: "assistant", content: silentFinal ? "" : "Sorry, that one can't be ordered." };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: callNow ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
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

describe("Genie survives server refusals", () => {
  it.each([
    ["an unsafe dish", () => ({ name: "add_to_cart", args: { dish_id: unsafeDish } }), "DISH_UNSAFE"],
    ["an unknown restaurant", () => ({ name: "get_menu", args: { restaurant_id: "R999" } }), "NOT_FOUND"],
    ["a confirmation that doesn't exist", () => ({ name: "place_order", args: { confirmation_id: "cnf_missing" } }), undefined],
  ] as const)("%s: the turn completes and the refusal reaches the model", async (_label, make, code) => {
    next = make();
    silentFinal = false;
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `gr-${crypto.randomUUID()}@test.local`, name: "G", diet: "veg", allergens: ["peanut"], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const events: { type: string; message?: string }[] = [];
    const r = await runGenieTurn({ actor, userText: "yes add it", emit: (e: { type: string }) => events.push(e) } as never);
    expect(events.some((e) => e.type === "error"), JSON.stringify(events.filter((e) => e.type === "error"))).toBe(false);
    const call = r.toolCalls.find((c) => c.name === next!.name);
    if (call) {
      expect(call.ok).toBe(false);
      if (code) expect((call.result as { error?: string }).error).toBe(code);
    }
    expect(r.text).toBeTruthy();
  }, 60_000);
});

describe("Genie never answers with silence", () => {
  it.each([
    ["the model says nothing at all", null],
    ["the model searches, then says nothing", { name: "search_restaurants", args: { query: "dosa" } }],
  ] as const)("%s: code writes the reply", async (_l, call) => {
    next = call as typeof next;
    silentFinal = true;
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `gs-${crypto.randomUUID()}@test.local`, name: "G", diet: "veg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const r = await runGenieTurn({ actor, userText: "masala dosa", emit: () => {} } as never);
    expect(r.text.trim().length).toBeGreaterThan(0);
  }, 60_000);
});

describe("an allergy mentioned but not named holds the order", () => {
  it("'I have an allergy': a preview is refused until the food is named", async () => {
    next = { name: "preview_order", args: {} };
    silentFinal = false;
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `gu-${crypto.randomUUID()}@test.local`, name: "G", diet: "veg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const r = await runGenieTurn({ actor, userText: "I have an allergy", emit: () => {} } as never);
    const call = r.toolCalls.find((c) => c.name === "preview_order")!;
    expect(call.ok).toBe(false);
    expect((call.result as { error: string }).error).toBe("NEEDS_PERSON_ANSWER");
  }, 60_000);
});
