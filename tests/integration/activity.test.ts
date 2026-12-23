import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { actorFromBearer, createApiToken } from "@/lib/auth";
import { recentActivity, summarise } from "@/lib/commerce/activity";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { createTwiggyServer } from "@/mcp/server";

afterAll(async () => {
  await pool.end();
});

async function connect(actor: Parameters<typeof createTwiggyServer>[0]) {
  const server = createTwiggyServer(actor);
  const client = new Client({ name: "t", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe("the activity feed", () => {
  it("records each assistant's calls with a short summary and the outcome", async () => {
    const [u] = await db.insert(schema.users).values({ email: `act-${crypto.randomUUID()}@test.local`, name: "Act", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const { token } = await createApiToken(u.id, "Cursor");
    const cursor = await connect((await actorFromBearer(`Bearer ${token}`))!);
    const genie = await connect((await loadActor(u.id))!);

    await cursor.callTool({ name: "search_restaurants", arguments: { query: "paneer", limit: 1 } });
    await cursor.callTool({ name: "place_order", arguments: { confirmation_id: "cnf_nope" } });
    await genie.callTool({ name: "view_cart", arguments: {} });

    const feed = await recentActivity((await loadActor(u.id))!);
    expect(feed.map((f) => [f.via, f.tool, f.ok])).toEqual([
      ["Genie", "view_cart", true],
      ["Cursor", "place_order", false],
      ["Cursor", "search_restaurants", true],
    ]);
    expect(feed[1].errorCode).toBe("CONFIRMATION_NOT_FOUND");
    expect(feed[2].summary).toMatch(/^"paneer" → \d+ restaurants$/);

    // Private to the person, and gone when they are.
    await db.delete(schema.users).where(eq(schema.users.id, u.id));
    expect(await db.select().from(schema.toolCalls).where(eq(schema.toolCalls.userId, u.id))).toHaveLength(0);
  });

  it("also records calls the server refused before any tool code ran (an invented argument)", async () => {
    const [u] = await db.insert(schema.users).values({ email: `act-${crypto.randomUUID()}@test.local`, name: "Act", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const { token } = await createApiToken(u.id, "Claude Desktop");
    const assistant = await connect((await actorFromBearer(`Bearer ${token}`))!);
    const r = await assistant.callTool({ name: "place_order", arguments: { confirmation_id: "cnf_x", confirmed: true } });
    expect(r.isError).toBe(true);
    const [entry] = await recentActivity((await loadActor(u.id))!);
    expect(entry).toMatchObject({ via: "Claude Desktop", tool: "place_order", ok: false, errorCode: "INVALID_ARGUMENTS", summary: "refused: confirmed" });
  });

  it("tags every call from one request with the same request id", async () => {
    const [u] = await db.insert(schema.users).values({ email: `act-${crypto.randomUUID()}@test.local`, name: "Act", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const server = createTwiggyServer(actor, { requestId: "req_same" });
    const client = new Client({ name: "t", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    await client.callTool({ name: "view_cart", arguments: {} });
    await client.callTool({ name: "search_restaurants", arguments: { query: "dosa", limit: 1 } });
    await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", made_up: 1 } }); // refused by the schema, still tagged
    const feed = await recentActivity(actor);
    expect(feed.map((f) => f.requestId)).toEqual(["req_same", "req_same", "req_same"]);
  });

  it("summarises only small, non-sensitive fields", () => {
    expect(summarise("add_to_cart", { dish_id: "D0042", quantity: 2, for_member: "Mom" }, {})).toBe("D0042 ×2 for Mom");
    expect(summarise("place_order", { confirmation_id: "cnf_x" }, { order_id: "ord_1", total: 272, deliver_to: "12 Secret Lane" })).toBe("ord_1 ₹272");
  });
});
