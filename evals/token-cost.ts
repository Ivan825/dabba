/** How many input tokens the Twiggy tool definitions and Genie's system prompt cost per request. */
import Anthropic from "@anthropic-ai/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { pool } from "../src/db";
import { GENIE_SYSTEM } from "../src/agent/prompt";
import { defaultAddress } from "../src/lib/geo";
import { createTwiggyServer } from "../src/mcp/server";

async function main() {
  const server = createTwiggyServer({ id: "00000000-0000-0000-0000-000000000000", name: "x", email: "x", diet: "veg", allergens: [], defaultBudget: 500, address: defaultAddress("Pune"), preferences: {}, household: [] });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "count", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const { tools } = await client.listTools();
  const defs = tools.map((t) => ({ name: t.name, description: t.description ?? "", input_schema: t.inputSchema as Anthropic.Tool.InputSchema }));
  const api = new Anthropic();
  const model = process.env.GENIE_MODEL || "claude-sonnet-5-5";
  const base = await api.messages.countTokens({ model, messages: [{ role: "user", content: "hi" }] });
  const withTools = await api.messages.countTokens({ model, tools: defs, messages: [{ role: "user", content: "hi" }] });
  const withAll = await api.messages.countTokens({ model, system: GENIE_SYSTEM, tools: defs, messages: [{ role: "user", content: "hi" }] });
  const tool = withTools.input_tokens - base.input_tokens;
  const sys = withAll.input_tokens - withTools.input_tokens;
  console.log({ model, tool_definitions_tokens: tool, system_prompt_tokens: sys, per_tool_avg: Math.round(tool / defs.length) });
  await client.close();
  await pool.end();
}
void main();
