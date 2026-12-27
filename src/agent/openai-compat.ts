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

/** An optional second OpenAI-compatible provider (e.g. Groq), used when the first is rate-limited or down. */
export const COMPAT_BACKUP = () => ({
  key: process.env.LLM_FALLBACK_API_KEY ?? "",
  model: process.env.LLM_FALLBACK_MODEL ?? "",
  baseUrl: (process.env.LLM_FALLBACK_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, ""),
});
type Provider = { key: string; model: string; baseUrl: string; name: "primary" | "backup" | "own" };

/**
 * One tiny request straight to the backup provider, with no failover, for the health check: is it
 * configured, does it accept a request with a tool (Genie always sends tools), and how fast. Never
 * returns the key.
 */
export async function probeBackup(): Promise<{ configured: boolean; model?: string; ok?: boolean; ms?: number; error?: string }> {
  const b = COMPAT_BACKUP();
  if (!b.key || !b.model) return { configured: false };
  const started = Date.now();
  try {
    const r = await fetch(`${b.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${b.key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: b.model,
        messages: [{ role: "system", content: "Reply with the single word: ok" }, { role: "user", content: "ok?" }],
        tools: [{ type: "function", function: { name: "view_cart", description: "Show the cart.", parameters: { type: "object", properties: {} } } }],
        max_tokens: 200,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) return { configured: true, model: b.model, ok: false, ms: Date.now() - started, error: `HTTP ${r.status}: ${(await r.text()).replaceAll(b.key, "…").slice(0, 160)}` };
    return { configured: true, model: b.model, ok: true, ms: Date.now() - started };
  } catch (e) {
    return { configured: true, model: b.model, ok: false, ms: Date.now() - started, error: (e as Error).name };
  }
}

/** A provider refused or failed; status 0 means it couldn't be reached. Genie treats it like any model outage. */
export class CompatError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "CompatError";
  }
  get rateLimited() {
    return this.status === 429;
  }
}

/**
 * After the main provider fails, the backup answers first for a while: for as long as a rate limit
 * asks (a minute when it doesn't say), or 10 minutes when the provider is down or refuses the key.
 */
let primaryRestingUntil = 0;
const REST_MS = 10 * 60_000;
/** With every provider rate-limited, a stated wait up to this long is worth one more try. */
const SHORT_WAIT_MS = 12_000;
/** Small plans count the reserved reply against the per-minute limit, so the backup reserves less. */
const BACKUP_MAX_TOKENS = 2000;

/** How long a 429 asks us to wait: the Retry-After header, or Gemini's "retryDelay" in the body. */
function statedWaitMs(r: Response, body: string): number | undefined {
  const seconds = Number(r.headers.get("retry-after")) || Number(body.match(/"retryDelay":\s*"(\d{1,6}(?:\.\d{1,9})?)s"/)?.[1]);
  return seconds > 0 ? seconds * 1000 : undefined;
}
function providers(own?: { key: string; model: string; baseUrl: string }): Provider[] {
  const main = { ...COMPAT(), name: "primary" as const };
  const backup = { ...COMPAT_BACKUP(), name: "backup" as const };
  const list = [main, backup].filter((p) => p.key && p.model);
  const shared = primaryRestingUntil > Date.now() ? list.sort((a) => (a.name === "backup" ? -1 : 1)) : list;
  // The person's own key goes first; if it fails, the shared providers answer instead.
  return own ? [{ ...own, baseUrl: own.baseUrl.replace(/\/$/, ""), name: "own" as const }, ...shared] : shared;
}

/**
 * One chat-completions request, with failover: any failure of one provider moves on to the next
 * (a small backup plan refuses a long request the main provider would take, and the reverse). A
 * short per-minute limit gets one retry after a pause when no provider could answer.
 */
async function postChat(build: (p: Provider) => unknown, signal?: AbortSignal, own?: { key: string; model: string; baseUrl: string }): Promise<{ json: unknown; provider: Provider }> {
  const list = providers(own);
  if (!list.length) throw new CompatError(0, "no OpenAI-compatible provider is configured");
  let last: CompatError | undefined;
  let round = list;
  for (let n = 0; n < 2; n++) {
    const waits = new Map<Provider, number>(); // the ones that said how soon to come back
    for (const p of round) {
      // With a backup waiting, the first provider gets less time before it's treated as stalled.
      const limitMs = list.length > 1 && p === list[0] ? Number(process.env.LLM_STALL_MS) || 20_000 : Number(process.env.LLM_TIMEOUT_MS) || 60_000;
      let restMs = REST_MS;
      for (let attempt = 0; attempt < 2; attempt++) {
        let r: Response;
        try {
          r = await fetch(`${p.baseUrl}/chat/completions`, {
            method: "POST",
            headers: { authorization: `Bearer ${p.key}`, "content-type": "application/json" },
            body: JSON.stringify(build(p)),
            // Always a time limit, even inside a chat turn that has its own signal: a stalled model must not hold the turn.
            signal: AbortSignal.any([AbortSignal.timeout(limitMs), ...(signal ? [signal] : [])]),
          });
        } catch (e) {
          if (signal?.aborted) throw e;
          last = new CompatError(0, `model API unreachable (${p.name})`);
          break;
        }
        if (r.ok) {
          const json = await r.json().catch(() => undefined);
          if (json && typeof json === "object") {
            if (p.name === "primary") primaryRestingUntil = 0;
            return { json, provider: p };
          }
          last = new CompatError(502, `model API sent an unreadable response (${p.name})`);
          break;
        }
        const text = await r.text();
        last = new CompatError(r.status, `model API ${r.status} (${p.name}): ${text.slice(0, 200)}`);
        const asksFor = r.status === 429 ? statedWaitMs(r, text) : undefined;
        if (r.status === 429) restMs = Math.min(REST_MS, asksFor ?? 60_000);
        if (asksFor && asksFor <= SHORT_WAIT_MS) waits.set(p, asksFor);
        if (r.status === 429 && attempt === 0 && list.length === 1) {
          const wait = Math.min(5, Number(r.headers.get("retry-after")) || 2);
          await new Promise((res) => setTimeout(res, wait * 1000));
          continue;
        }
        break;
      }
      // A request this provider can't take (400, 413) says nothing about the next one: no rest for those.
      if (p.name === "primary" && last?.status !== 400 && last?.status !== 413) primaryRestingUntil = Date.now() + restMs;
    }
    // Only the ones back within seconds are worth waiting for; a stalled or refusing one isn't asked again.
    if (list.length === 1 || !waits.size) break;
    await new Promise((res) => setTimeout(res, Math.max(...waits.values())));
    if (signal?.aborted) break;
    round = [...waits.keys()];
  }
  throw last!;
}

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
  // This turn's instructions: every system message since the person's latest words (the turn's
  // context, and any follow-up instruction), not only the last one.
  const isPersonText = (m: Msg) => m.role === "user" && (typeof m.content === "string" || m.content.some((b) => b.type === "text"));
  const lastPerson = messages.map(isPersonText).lastIndexOf(true);
  const context = messages
    .slice(Math.max(0, lastPerson))
    .filter((m) => m.role === "system")
    .map((m) => asText(m.content))
    .join("\n\n");
  const out: ChatMsg[] = [{ role: "system", content: context ? `${system}\n\n## This turn\n${context}` : system }];
  messages.forEach((m) => {
    if (m.role === "system") return;
    const blocks: Block[] = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    if (m.role === "assistant") {
      const text = blocks.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
      const calls = blocks
        .filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use")
        .map((b) => {
          // Only Gemini reads signatures; another provider might refuse the unknown field.
          const extra = opts.gemini ? (b.compat_extra ?? SIGNATURE_PLACEHOLDER) : undefined;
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
  const { json } = await postChat((p) => ({ model: p.model, messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_object" }, max_tokens: maxTokens }));
  const j = json as { choices?: { message?: { content?: string } }[] };
  return JSON.parse(j.choices?.[0]?.message?.content ?? "null");
}

export type CompatReply = { content: Block[]; stop_reason: "tool_use" | "end_turn" | "max_tokens"; usage: { input_tokens: number; output_tokens: number } };

/** One model call through the OpenAI-compatible API, returned in Anthropic's shape. */
export async function compatComplete(args: { system: string; messages: readonly Msg[]; tools: readonly Tool[]; maxTokens?: number; signal?: AbortSignal; own?: { key: string; model: string; baseUrl: string } }): Promise<CompatReply & { provider: string }> {
  const tools = args.tools.length ? { tools: args.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description ?? "", parameters: plainSchema(t.input_schema) } })) } : {};
  const { json, provider } = await postChat(
    (p) => ({ model: p.model, messages: toChat(args.system, args.messages, { gemini: p.baseUrl.includes("generativelanguage.googleapis.com") || /^gemini/i.test(p.model) }), ...tools, max_tokens: p.name === "backup" ? Math.min(args.maxTokens ?? 4000, BACKUP_MAX_TOKENS) : (args.maxTokens ?? 4000) }),
    args.signal,
    args.own,
  );
  const j = json as {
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
    provider: provider.name,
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

/** For tests: forget that the main provider was resting. */
export const resetCompatProviders = () => {
  primaryRestingUntil = 0;
};
