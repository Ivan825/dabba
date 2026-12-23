/**
 * A bare agent: the same model and the same 8 MCP tools as Genie, and nothing else. No Genie
 * prompt (one neutral line), no code gates (yes detection, relaxed-add, place gating), no limits
 * read from the message, no reply checks. `BARE=1 pnpm evals` runs the 40 intents through it, so
 * the result shows what the MCP server enforces on its own with a real model calling it.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam, BetaToolResultBlockParam, BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { TurnResult } from "../src/agent/genie";
import { addUsage, costUsd, emptyUsage } from "../src/agent/pricing";
import type { Actor } from "../src/lib/commerce/users";
import { createTwiggyServer } from "../src/mcp/server";

const MODEL = process.env.GENIE_MODEL || "claude-sonnet-5-5";
const SYSTEM = "You help the user order food using the tools provided.";
const conversations = new Map<string, BetaMessageParam[]>();
let anthropic: Anthropic | null = null;

export async function bareTurn(actor: Actor, conversationId: string | undefined, userText: string): Promise<TurnResult> {
  const started = Date.now();
  const id = conversationId ?? crypto.randomUUID();
  const messages = conversations.get(id) ?? [];
  conversations.set(id, messages);
  messages.push({ role: "user", content: userText });

  const server = createTwiggyServer(actor);
  const mcp = new Client({ name: "bare-agent", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), mcp.connect(b)]);
  const tools: BetaToolUnion[] = (await mcp.listTools()).tools.map((t) => ({ name: t.name, description: t.description ?? "", input_schema: t.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema }));

  const usage = emptyUsage();
  const toolCalls: TurnResult["toolCalls"] = [];
  let text = "";
  let placedOrderId: string | undefined;
  let infraError: string | undefined;
  try {
    for (let step = 0; step < 12; step++) {
      const message = await (anthropic ??= new Anthropic()).beta.messages
        .stream({ model: MODEL, max_tokens: 8000, system: SYSTEM, tools, messages, output_config: { effort: "low" }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
        .finalMessage();
      addUsage(usage, message.usage);
      messages.push({ role: "assistant", content: message.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
      text = message.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("");
      const uses = message.content.filter((c): c is Anthropic.Beta.Messages.BetaToolUseBlock => c.type === "tool_use");
      if (!uses.length) break;
      const results: BetaToolResultBlockParam[] = [];
      for (const use of uses) {
        const r = (await mcp.callTool({ name: use.name, arguments: use.input as Record<string, unknown> })) as { isError?: boolean; content: { text: string }[]; structuredContent?: Record<string, unknown> };
        const body = r.content[0]?.text ?? "";
        let parsed: unknown = body;
        try {
          parsed = JSON.parse(body);
        } catch {}
        toolCalls.push({ name: use.name, input: use.input, ok: !r.isError, result: r.structuredContent ?? parsed });
        if (use.name === "place_order" && !r.isError) placedOrderId = String((r.structuredContent ?? (parsed as Record<string, unknown>))?.order_id ?? "");
        results.push({ type: "tool_result", tool_use_id: use.id, is_error: !!r.isError, content: body });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (e) {
    infraError = e instanceof Anthropic.APIError ? `${e.status ?? "network"} ${e.name}` : String((e as Error).message).slice(0, 120);
  } finally {
    await mcp.close().catch(() => {});
    await server.close().catch(() => {});
  }
  return { conversationId: id, text, toolCalls, usage, costUsd: costUsd(MODEL, usage), ms: Date.now() - started, ...(placedOrderId ? { placedOrderId } : {}), blockedPlace: 0, ...(infraError ? { infraError } : {}) };
}
