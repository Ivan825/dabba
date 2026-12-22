/**
 * Interop check for the ₹2,000 confirmation form, with the official MCP SDK client over HTTP.
 *
 *   BASE_URL=http://localhost:3000 pnpm tsx evals/real-client/elicit-client.ts [accept|decline]
 *
 * The client declares form elicitation, builds a ₹2,000+ cart, calls place_order once, and answers
 * the server's form the way a person would. With "accept" the single call places the order; with
 * "decline" it returns SECOND_CONFIRMATION_REQUIRED and nothing is ordered.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const answer = process.argv[2] === "decline" ? "decline" : "accept";

async function main() {
  const { token } = (await (
    await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", city: "Pune", budget: 5000 }) })
  ).json()) as { token: string };

  const client = new Client({ name: "dabba-elicit-check", version: "1.0.0" }, { capabilities: { elicitation: { form: {} } } });
  const asked: string[] = [];
  client.setRequestHandler(ElicitRequestSchema, async (req) => {
    asked.push(String(req.params.message));
    return answer === "accept" ? { action: "accept", content: { confirm: true } } : { action: "decline" };
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));

  const text = (r: unknown) => JSON.parse(((r as { content: { text: string }[] }).content[0]).text);
  const s = text(await client.callTool({ name: "search_restaurants", arguments: { query: "paneer", limit: 1 } }));
  await client.callTool({ name: "add_to_cart", arguments: { dish_id: s.restaurants[0].top_dishes[0].dish_id, quantity: 10 } });
  const p = text(await client.callTool({ name: "preview_order", arguments: {} }));
  const placed = await client.callTool({ name: "place_order", arguments: { confirmation_id: p.confirmation_id } });
  const out = text(placed);
  console.log(`preview ₹${p.total}; form shown: ${asked.length ? `"${asked[0]}"` : "no"}; answered: ${answer}`);
  console.log(placed.isError ? `not placed: ${out.error}` : `placed ${out.order_id} (${out.second_confirmation})`);
  await client.close();
  const ok = asked.length === 1 && (answer === "accept" ? !placed.isError && out.status === "PLACED" : out.error === "SECOND_CONFIRMATION_REQUIRED");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
