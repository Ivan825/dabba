/**
 * Rebuild a Genie conversation as the chat shows it, so a reload (or a click on a recent chat)
 * brings it back: the person's messages, Genie's replies with their tool traces, previews and
 * orders. A preview is live (its Yes button works) only if it is still the conversation's
 * pending one and hasn't expired; orders come back with their current status.
 */
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { trackOrder } from "@/lib/commerce/orders";
import type { Actor } from "@/lib/commerce/users";

type Block = { type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean };
type Message = { role: "user" | "assistant" | "system"; content: string | Block[] };

export type ChatItem =
  | { kind: "user"; id: string; text: string }
  | { kind: "assistant"; id: string; text: string; tools: { id: string; name: string; input: unknown; ok: boolean; result: unknown }[] }
  | { kind: "preview"; id: string; preview: Record<string, unknown>; live: boolean; yesesNeeded: number }
  | { kind: "order"; id: string; order: Awaited<ReturnType<typeof trackOrder>> };

const blocks = (m: Message): Block[] => (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content);
const parse = (c: unknown): unknown => {
  const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((b: { text?: string }) => b.text ?? "").join("") : "";
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

export async function chatItems(actor: Actor, conversationId: string): Promise<{ items: ChatItem[]; conversationId: string } | null> {
  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, conversationId), eq(schema.conversations.userId, actor.id)));
  if (!conv) return null;
  const rows = await db.select().from(schema.conversationMessages).where(eq(schema.conversationMessages.conversationId, conv.id)).orderBy(asc(schema.conversationMessages.seq));
  const messages = rows.map((r) => JSON.parse(r.content) as Message);

  const items: ChatItem[] = [];
  const pending = conv.pending;
  let current: Extract<ChatItem, { kind: "assistant" }> | null = null;
  const toolById = new Map<string, Extract<ChatItem, { kind: "assistant" }>["tools"][number]>();
  const orderIds: string[] = [];

  for (const [i, m] of messages.entries()) {
    if (m.role === "system") continue;
    if (m.role === "user") {
      const bs = blocks(m);
      const results = bs.filter((b) => b.type === "tool_result");
      if (!results.length) {
        const text = bs.map((b) => b.text ?? "").join("").trim();
        if (text) items.push({ kind: "user", id: `u${i}`, text });
        current = null;
        continue;
      }
      for (const r of results) {
        const t = toolById.get(r.tool_use_id ?? "");
        if (!t) continue;
        t.ok = !r.is_error;
        t.result = parse(r.content);
        const res = t.result as Record<string, unknown>;
        if (t.ok && t.name === "preview_order" && typeof res?.confirmation_id === "string") {
          const live = pending?.confirmationId === res.confirmation_id && Date.parse(String(res.expires_at)) > Date.now();
          items.push({ kind: "preview", id: `p${i}`, preview: res, live, yesesNeeded: Number(res.total) > 2000 ? 2 : 1 });
        }
        if (t.ok && t.name === "place_order" && typeof res?.order_id === "string") orderIds.push(res.order_id);
      }
      continue;
    }
    // assistant
    if (!current) {
      current = { kind: "assistant", id: `a${i}`, text: "", tools: [] };
      items.push(current);
    }
    const bs = blocks(m);
    const uses = bs.filter((b) => b.type === "tool_use");
    for (const u of uses) {
      const t = { id: u.id ?? `t${i}`, name: u.name ?? "tool", input: u.input, ok: true, result: undefined as unknown };
      current.tools.push(t);
      toolById.set(t.id, t);
    }
    // Text in a step that also calls tools is Genie thinking aloud, not the reply.
    if (!uses.length) current.text = bs.filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
  }

  for (const id of orderIds) {
    const order = await trackOrder(actor, id).catch(() => null);
    if (order) items.push({ kind: "order", id: `o-${id}`, order });
  }
  return { items: items.filter((x) => x.kind !== "assistant" || x.text || x.tools.length), conversationId: conv.id };
}
