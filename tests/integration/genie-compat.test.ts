import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

// Two fake model APIs on localhost: Anthropic answering "credit balance too low", and an
// OpenAI-compatible one that searches, then answers. No real key or network is used.
const seen: { body: { messages: { role: string; tool_call_id?: string }[]; tools?: { function: { name: string } }[] } }[] = [];
let anthropic: Server;
let compat: Server;
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

beforeAll(async () => {
  anthropic = createServer((_req, res) => {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }));
  });
  compat = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw);
      seen.push({ body });
      const hasResult = body.messages.some((m: { role: string }) => m.role === "tool");
      const message = hasResult
        ? { role: "assistant", content: "I found paneer dishes under ₹300 for you." }
        : { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "search_restaurants", arguments: JSON.stringify({ query: "paneer", max_price: 300, limit: 3 }) }, extra_content: { google: { thought_signature: "SIG-1" } } }] };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ finish_reason: hasResult ? "stop" : "tool_calls", message }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
    });
  });
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${await listen(anthropic)}`;
  process.env.ANTHROPIC_API_KEY ??= "test-key-not-used";
  process.env.LLM_BASE_URL = `http://127.0.0.1:${await listen(compat)}`;
  process.env.LLM_API_KEY = "test-compat-key";
  process.env.LLM_MODEL = "gemini-test-model";
  process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "100000000";
  process.env.GENIE_DAILY_BUDGET_CENTS = "100000000";
});
afterAll(async () => {
  anthropic.close();
  compat.close();
  await pool.end();
});

describe("Genie on an OpenAI-compatible model", () => {
  it("switches there when Anthropic is out of credit, runs the real tools, and answers", async () => {
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `compat-${crypto.randomUUID()}@test.local`, name: "C", diet: "veg", allergens: ["peanut"], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const r = await runGenieTurn({ actor: (await loadActor(u.id))!, userText: "paneer under 300" });
    expect(r.text).toBe("I found paneer dishes under ₹300 for you.");
    const search = r.toolCalls.find((c) => c.name === "search_restaurants")!;
    expect(search.ok).toBe(true);
    // The person's rules were applied in code to the model's call, whichever model made it.
    const found = search.result as { restaurants: { top_dishes: { allergens: string[]; veg_type: string }[] }[] };
    expect(found.restaurants.length).toBeGreaterThan(0);
    for (const r of found.restaurants) for (const d of r.top_dishes) {
      expect(d.allergens).not.toContain("peanut");
      expect(["veg", "jain"]).toContain(d.veg_type);
    }
    expect(r.costUsd).toBe(0);
    // The model saw the 8 tools, and the tool result came back as a tool message.
    expect(seen[0].body.tools?.length).toBe(8);
    expect(seen.at(-1)!.body.messages.some((m) => m.role === "tool" && m.tool_call_id === "call_1")).toBe(true);
    // The tool call's signature (Gemini 3 needs it) went back with the call on the next request.
    expect(JSON.stringify(seen.at(-1)!.body.messages)).toContain("SIG-1");
  }, 60_000);
});
