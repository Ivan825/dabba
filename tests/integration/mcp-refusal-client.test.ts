import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { createTwiggyServer } from "@/mcp/server";

afterAll(async () => {
  await pool.end();
});

/**
 * A standard SDK client that has listed the tools validates structured results against their
 * output schemas. A refusal must come back as a refusal (isError with error/message/remedy), never
 * as a client-side schema error, for every tool. This is the path Genie itself takes.
 */
describe("refusals reach SDK clients that listed the tools", () => {
  it("every tool's refusal comes back as a structured refusal", async () => {
    const [u] = await db.insert(schema.users).values({ email: `rf-${crypto.randomUUID()}@test.local`, name: "R", diet: "veg", allergens: ["peanut"], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const server = createTwiggyServer(actor);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "1.0.0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const { tools } = await client.listTools();
    expect(tools.every((t) => t.outputSchema)).toBe(true);
    const refusals: [string, Record<string, unknown>][] = [
      ["search_restaurants", { city: "Atlantis" }],
      ["get_menu", { restaurant_id: "R999" }],
      ["add_to_cart", { dish_id: "D99999" }],
      ["view_cart", {}],
      ["preview_order", {}],
      ["place_order", { confirmation_id: "cnf_nope" }],
      ["track_order", {}],
      ["cancel_order", {}],
    ];
    for (const [name, args] of refusals) {
      const r = await client.callTool({ name, arguments: args });
      if (name === "view_cart") continue; // an empty cart is not a refusal
      expect(r.isError, name).toBe(true);
      const body = JSON.parse((r.content as { text: string }[])[0].text) as { error?: string; message?: string };
      expect(body.error, name).toBeTruthy();
      expect(body.message, name).toBeTruthy();
      expect((r._meta as Record<string, { error?: string }>)["dabba/error"].error, name).toBe(body.error);
      expect(r.structuredContent, name).toBeUndefined();
    }
  });
});
