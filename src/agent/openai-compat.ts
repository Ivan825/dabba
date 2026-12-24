/**
 * Genie's model through any OpenAI-compatible chat API (Google Gemini via AI Studio, Groq,
 * OpenRouter…), for when Anthropic can't be used. Genie keeps its conversation in Anthropic's
 * message shape; this converts it to chat-completions messages and tools, makes one call, and
 * converts the reply back, so the rest of the loop (every gate, every check, the stored history) is
 * the same whichever model answers. Configured by LLM_API_KEY, LLM_MODEL and LLM_BASE_URL (default:
 * Gemini's OpenAI-compatible endpoint).
 */
export type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown; compat_extra?: unknown }
  | { type: "tool_result"; tool_use_id: string; content?: unknown; is_error?: boolean }
  | { type: string; [k: string]: unknown };
export type Msg = { role: "user" | "assistant" | "system"; content: string | Block[] };
export type Tool = { name: string; description?: string; input_schema: unknown };
type ChatMsg =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown }[] }
  | { role: "tool"; tool_call_id: string; content: string };

export const COMPAT = () => ({
  key: process.env.LLM_API_KEY ?? "",
  model: process.env.LLM_MODEL ?? "",
  baseUrl: (process.env.LLM_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai").replace(/\/$/, ""),
});
export const compatConfigured = () => !!(COMPAT().key && COMPAT().model);

const asText = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => (b && typeof b === "object" && "text" in b ? String((b as { text: unknown }).text) : JSON.stringify(b))).join("\n") : JSON.stringify(c ?? "");

/**
 * Anthropic-shaped history → chat-completions messages. Only the latest per-turn context message is
 * kept (on Anthropic it is "cleared at the next user message"), and it joins the system prompt as
 * one leading system message: some APIs (Gemini's among them) take instructions only there.
 */
/**
 * Gemini 3 attaches a "thought signature" to each tool call and refuses the next request unless it
 * comes back with the call. It is kept on the tool_use block (compat_extra) and sent back here. A call
 * without one (made by Claude, or written by code) gets Google's documented placeholder.
 */
const SIGNATURE_PLACEHOLDER = { google: { thought_signature: "skip_thought_signature_validator" } };

export function toChat(system: string, messages: readonly Msg[], opts: { gemini?: boolean } = {}): ChatMsg[] {
  const lastSystem = messages.map((m) => m.role).lastIndexOf("system");
  const context = lastSystem >= 0 ? asText(messages[lastSystem].content) : "";
  const out: ChatMsg[] = [{ role: "system", content: context ? `${system}\n\n## This turn\n${context}` : system }];
  messages.forEach((m) => {
    if (m.role === "system") return;
    const blocks: Block[] = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    if (m.role === "assistant") {
      const text = blocks.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
      const calls = blocks
        .filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use")
        .map((b) => {
          const extra = b.compat_extra ?? (opts.gemini ? SIGNATURE_PLACEHOLDER : undefined);
          return { id: b.id, type: "function" as const, function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) }, ...(extra ? { extra_content: extra } : {}) };
        });
      out.push({ role: "assistant", content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
      return;
    }
    for (const b of blocks) if (b.type === "tool_result") out.push({ role: "tool", tool_call_id: (b as { tool_use_id: string }).tool_use_id, content: asText((b as { content?: unknown }).content) });
    const text = blocks.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n");
    if (text) out.push({ role: "user", content: text });
  });
  return out;
}

/** JSON Schema keywords some OpenAI-compatible APIs (Gemini's among them) reject, removed recursively. */
export function plainSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(plainSchema);
  if (!s || typeof s !== "object") return s;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === "$schema" || k === "additionalProperties" || k === "$id" || k === "examples") continue;
    if (k === "const") {
      out.enum = [v];
      continue;
    }
    // OpenAPI-style schemas (Gemini) have no exclusive bounds: "> 0" for an integer is "≥ 1".
    if ((k === "exclusiveMinimum" || k === "exclusiveMaximum") && typeof v === "number") {
      const int = (s as { type?: unknown }).type === "integer";
      if (k === "exclusiveMinimum") out.minimum = int ? v + 1 : v;
      else out.maximum = int ? v - 1 : v;
      continue;
    }
    out[k] = plainSchema(v);
  }
  return out;
}

/** A JSON answer from the OpenAI-compatible model (for small structured jobs such as translation). */
export async function compatJson(system: string, user: string, maxTokens = 8000): Promise<unknown> {
  const { key, model, baseUrl } = COMPAT();
  const r = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_object" }, max_tokens: maxTokens }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`model API ${r.status}`);
  const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
  return JSON.parse(j.choices?.[0]?.message?.content ?? "null");
}

export type CompatReply = { content: Block[]; stop_reason: "tool_use" | "end_turn" | "max_tokens"; usage: { input_tokens: number; output_tokens: number } };

/** One model call through the OpenAI-compatible API, returned in Anthropic's shape. */
export async function compatComplete(args: { system: string; messages: readonly Msg[]; tools: readonly Tool[]; maxTokens?: number; signal?: AbortSignal }): Promise<CompatReply> {
  const { key, model, baseUrl } = COMPAT();
  const r = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      messages: toChat(args.system, args.messages, { gemini: baseUrl.includes("generativelanguage.googleapis.com") }),
      ...(args.tools.length ? { tools: args.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description ?? "", parameters: plainSchema(t.input_schema) } })) } : {}),
      max_tokens: args.maxTokens ?? 4000,
    }),
    signal: args.signal ?? AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`model API ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as {
    choices?: { finish_reason?: string; message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string }; extra_content?: unknown }[] } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const choice = j.choices?.[0];
  const content: Block[] = [];
  if (choice?.message?.content) content.push({ type: "text", text: choice.message.content });
  for (const [i, c] of (choice?.message?.tool_calls ?? []).entries()) {
    let input: unknown = {};
    try {
      input = JSON.parse(c.function?.arguments || "{}");
    } catch {
      input = {};
    }
    content.push({ type: "tool_use", id: c.id || `call_${Date.now()}_${i}`, name: c.function?.name ?? "", input, ...(c.extra_content ? { compat_extra: c.extra_content } : {}) });
  }
  const hasTools = content.some((b) => b.type === "tool_use");
  return {
    content,
    stop_reason: hasTools ? "tool_use" : choice?.finish_reason === "length" ? "max_tokens" : "end_turn",
    usage: { input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0 },
  };
}

/** The same history for Anthropic, without the fields only the OpenAI-compatible model reads. */
export function forAnthropic<T>(messages: T[]): T[] {
  return messages.map((m) => {
    const c = (m as { content?: unknown }).content;
    if (!Array.isArray(c) || !c.some((b) => b && typeof b === "object" && "compat_extra" in b)) return m;
    return { ...m, content: c.map((b) => (b && typeof b === "object" && "compat_extra" in b ? (({ compat_extra: _x, ...rest }) => (void _x, rest))(b as Record<string, unknown>) : b)) };
  });
}
