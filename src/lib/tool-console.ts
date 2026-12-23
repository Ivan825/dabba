import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Actor } from "@/lib/commerce/users";
import { createTwiggyServer } from "@/mcp/server";

/**
 * The tool console: the same MCP server an AI assistant talks to, called by the signed-in person
 * from the browser. Every rule applies exactly as it does for an assistant: their profile, the
 * cart's limits, preview before place, a clear yes in user_said, ₹2,000 step-up.
 */
export const CONSOLE_TOOLS = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"] as const;
export type ConsoleTool = (typeof CONSOLE_TOOLS)[number];
export const isConsoleTool = (n: string): n is ConsoleTool => (CONSOLE_TOOLS as readonly string[]).includes(n);

/** Example arguments shown first for each tool. */
export const EXAMPLES: Record<ConsoleTool, Record<string, unknown>> = {
  search_restaurants: { query: "paneer", max_price: 300, limit: 3 },
  get_menu: { restaurant_id: "R001" },
  add_to_cart: { dish_id: "D0001", quantity: 1 },
  view_cart: {},
  preview_order: {},
  place_order: { confirmation_id: "(from preview_order)", user_said: "yes, place it" },
  track_order: { order_id: "(from place_order)" },
  cancel_order: { order_id: "(from place_order)" },
};

async function connect(actor: Actor) {
  const server = createTwiggyServer(actor, { requestId: `console_${crypto.randomUUID().slice(0, 12)}` });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "dabba-tool-console", version: "1.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, close: () => client.close().catch(() => {}) };
}

export async function listConsoleTools(actor: Actor) {
  const { client, close } = await connect(actor);
  try {
    const { tools } = await client.listTools();
    return tools.filter((t) => isConsoleTool(t.name)).map((t) => ({ name: t.name as ConsoleTool, title: t.title ?? t.name, description: t.description ?? "", readOnly: !!t.annotations?.readOnlyHint, example: EXAMPLES[t.name as ConsoleTool] }));
  } finally {
    await close();
  }
}

export async function callConsoleTool(actor: Actor, name: ConsoleTool, args: Record<string, unknown>) {
  const { client, close } = await connect(actor);
  const started = Date.now();
  try {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[]; structuredContent?: unknown };
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    let result: unknown = r.structuredContent;
    if (result === undefined) {
      try {
        result = JSON.parse(text);
      } catch {
        result = text;
      }
    }
    return { ok: !r.isError, ms: Date.now() - started, result };
  } finally {
    await close();
  }
}
