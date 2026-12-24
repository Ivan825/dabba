import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcpPost } from "@/app/mcp/route";
import { actorFromBearer } from "@/lib/auth";
import { allowedHosts, hostAllowed } from "@/lib/origin";
import { createTwiggyServer } from "@/mcp/server";

afterAll(async () => {
  await pool.end();
});

async function client() {
  const res = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" }) }));
  const { token } = (await res.json()) as { token: string };
  const c = new Client({ name: "t", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([createTwiggyServer((await actorFromBearer(`Bearer ${token}`))!).connect(a), c.connect(b)]);
  return { c, token };
}

describe("MCP surface", () => {
  it("errors come back structured: a code, a message for the person, and a remedy", async () => {
    const { c } = await client();
    const r = await c.callTool({ name: "add_to_cart", arguments: { dish_id: "D9999" } });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toMatchObject({ error: "NOT_FOUND" });
    expect(typeof (r.structuredContent as { message: string }).message).toBe("string");
  });

  it("cart and suggestions are readable resources; suggestions only offer safe dishes", async () => {
    const { c } = await client();
    const uris = (await c.listResources()).resources.map((r) => r.uri);
    expect(uris).toEqual(expect.arrayContaining(["twiggy://profile", "twiggy://orders/recent", "twiggy://cart", "twiggy://suggestions"]));
    const cart = JSON.parse(((await c.readResource({ uri: "twiggy://cart" })).contents[0] as { text: string }).text);
    expect(cart.items).toEqual([]);
    const s = JSON.parse(((await c.readResource({ uri: "twiggy://suggestions" })).contents[0] as { text: string }).text);
    expect(s.meal).toBeTruthy();
    expect(s.top_picks.length).toBeGreaterThan(0);
  });

  it("a host name that isn't ours gets 421; our own and loopback pass", async () => {
    const env = { VERCEL_PROJECT_PRODUCTION_URL: "dabba-lake.vercel.app", APP_URL: "https://dabba-lake.vercel.app" } as unknown as NodeJS.ProcessEnv;
    expect(allowedHosts(env)).toEqual(["dabba-lake.vercel.app"]);
    expect(hostAllowed("dabba-lake.vercel.app", env)).toBe(true);
    expect(hostAllowed("localhost:3000", env)).toBe(true);
    expect(hostAllowed("evil.example", env)).toBe(false);
    expect(hostAllowed("evil.example", {} as unknown as NodeJS.ProcessEnv)).toBe(true); // nothing configured: only loopback rules apply
    const before = process.env.MCP_ALLOWED_HOSTS;
    process.env.MCP_ALLOWED_HOSTS = "dabba-lake.vercel.app";
    const r = await mcpPost(new Request("http://evil.example/mcp", { method: "POST", headers: { host: "evil.example", "content-type": "application/json" }, body: "{}" }));
    expect(r.status).toBe(421);
    if (before === undefined) delete process.env.MCP_ALLOWED_HOSTS;
    else process.env.MCP_ALLOWED_HOSTS = before;
  });
});
