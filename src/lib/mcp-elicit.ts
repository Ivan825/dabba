/**
 * MCP elicitation for the ₹2,000 second confirmation, on a stateless server.
 *
 * Above ₹2,000 place_order always takes a second confirmation (see placeOrder). When the client
 * supports form elicitation, the server can ask the person directly instead of relying on the
 * assistant to ask: it sends `elicitation/create` on the open response stream of the tool call,
 * and the client's form is answered by the person, not the model.
 *
 * Two problems of a stateless, multi-instance server are solved here:
 *  - capabilities: a request never sees the client's `initialize`, so the capabilities it declared
 *    are remembered per token when `initialize` arrives;
 *  - replies: the client answers with a separate POST that may reach another instance, so /mcp
 *    stores replies to our elicitations in Postgres and the waiting call polls for its own id.
 *
 * Fail closed: decline, cancel, a malformed answer, a timeout or any error means "not confirmed",
 * and the caller falls back to the ordinary two-call step-up.
 */
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

export type ClientCaps = { elicitationForm: boolean; protocolVersion?: string; clientName?: string };

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);

/** Read what a client declared in `initialize` (null for any other message). */
export function capsFromInitialize(message: unknown): ClientCaps | null {
  if (!isObj(message) || message.method !== "initialize" || !isObj(message.params)) return null;
  const p = message.params;
  const caps = isObj(p.capabilities) ? p.capabilities : {};
  const elicitation = caps.elicitation;
  // Spec: an empty `elicitation: {}` means form mode; `{ form: {} }` says it explicitly.
  const elicitationForm = isObj(elicitation) && (Object.keys(elicitation).length === 0 || isObj(elicitation.form));
  const info = isObj(p.clientInfo) ? p.clientInfo : {};
  return {
    elicitationForm,
    ...(typeof p.protocolVersion === "string" ? { protocolVersion: p.protocolVersion } : {}),
    ...(typeof info.name === "string" ? { clientName: info.name.slice(0, 80) } : {}),
  };
}

export async function rememberClientCaps(tokenId: string, caps: ClientCaps) {
  await db.update(schema.apiTokens).set({ clientCaps: caps }).where(eq(schema.apiTokens.id, tokenId));
}

const ID_PREFIX = "dabba-elicit-";

/** A POST that carries only JSON-RPC responses (a client answering a server request). */
export function onlyResponses(body: unknown): Json[] | null {
  const list = Array.isArray(body) ? body : [body];
  if (!list.length) return null;
  const ok = list.every((m) => isObj(m) && m.jsonrpc === "2.0" && "id" in m && !("method" in m) && ("result" in m || "error" in m));
  return ok ? (list as Json[]) : null;
}

/** Keep replies to our own elicitations, bound to the caller. Anything else is ignored. */
export async function storeReplies(userId: string, replies: Json[]) {
  for (const r of replies) {
    if (typeof r.id !== "string" || !r.id.startsWith(ID_PREFIX) || r.id.length > 80) continue;
    await db
      .insert(schema.mcpReplies)
      .values({ id: r.id, userId, payload: r })
      .onConflictDoNothing();
  }
}

export type Confirmation = { confirmed: boolean; reason: "accepted" | "declined" | "cancelled" | "timeout" | "error" };

/**
 * Ask the person, through their client, to confirm. `send` writes a JSON-RPC request on the
 * current tool call's response stream.
 */
export async function askPersonToConfirm(
  send: (message: Json) => Promise<void>,
  userId: string,
  form: { message: string; label: string },
  opts: { timeoutMs?: number; pollMs?: number } = {},
): Promise<Confirmation> {
  const id = `${ID_PREFIX}${randomBytes(12).toString("base64url")}`;
  try {
    await send({
      jsonrpc: "2.0",
      id,
      method: "elicitation/create",
      params: {
        mode: "form",
        message: form.message,
        requestedSchema: {
          type: "object",
          properties: { confirm: { type: "boolean", title: form.label, description: "Only you can answer this; your assistant cannot." } },
          required: ["confirm"],
        },
      },
    });
  } catch {
    return { confirmed: false, reason: "error" };
  }
  const deadline = Date.now() + (opts.timeoutMs ?? 45_000);
  while (Date.now() < deadline) {
    const [row] = await db
      .delete(schema.mcpReplies)
      .where(and(eq(schema.mcpReplies.id, id), eq(schema.mcpReplies.userId, userId)))
      .returning();
    if (row) return readAnswer(row.payload as Json);
    await new Promise((r) => setTimeout(r, opts.pollMs ?? 400));
  }
  return { confirmed: false, reason: "timeout" };
}

/** Only an explicit accept with confirm === true counts. */
export function readAnswer(reply: Json): Confirmation {
  if (!isObj(reply.result)) return { confirmed: false, reason: "error" };
  const { action, content } = reply.result;
  if (action === "decline") return { confirmed: false, reason: "declined" };
  if (action !== "accept") return { confirmed: false, reason: "cancelled" };
  return isObj(content) && content.confirm === true ? { confirmed: true, reason: "accepted" } : { confirmed: false, reason: "declined" };
}
