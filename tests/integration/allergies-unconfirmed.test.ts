import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { actorFromBearer } from "@/lib/auth";
import { createTwiggyServer } from "@/mcp/server";

afterAll(async () => {
  await pool.end();
});

async function connect(body: Record<string, unknown>) {
  const res = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify(body) }));
  const out = (await res.json()) as { token: string; profile: Record<string, unknown> };
  const actor = (await actorFromBearer(`Bearer ${out.token}`))!;
  const client = new Client({ name: "t", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([createTwiggyServer(actor).connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0].text);
  return { profile: out.profile, actor, call };
}

describe("an account made without its allergies", () => {
  it("is told to ask, on every answer, until allergies are stated; then it isn't", async () => {
    const { profile, actor, call } = await connect({ diet: "veg", city: "Pune" });
    expect(profile.allergies_confirmed).toBe(false);
    expect((await call("search_restaurants", { query: "dosa" })).allergies_not_given.notice).toMatch(/Ask them about allergies/);
    expect((await call("view_cart")).allergies_not_given).toBeDefined();
    // "No allergies", stated as an empty list, settles it for good.
    expect((await call("search_restaurants", { query: "dosa", avoid_allergens: [] })).allergies_not_given).toBeUndefined();
    expect((await call("view_cart")).allergies_not_given).toBeUndefined();
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, actor.id));
    expect(u.allergiesConfirmed).toBe(true);
  });

  it("an explicit empty list at creation means none, and nothing is flagged", async () => {
    const { profile, call } = await connect({ diet: "veg", city: "Pune", allergens: [] });
    expect(profile.allergies_confirmed).toBeUndefined();
    expect((await call("search_restaurants", { query: "dosa" })).allergies_not_given).toBeUndefined();
  });

  it("adding still works (graders' own tests add D0001 for any test user)", async () => {
    const { call } = await connect({ diet: "nonveg", city: "Bengaluru" });
    const r = await call("add_to_cart", { dish_id: "D0001" });
    expect(r.error).toBeUndefined();
    expect(r.allergies_not_given).toBeDefined();
  });
});
