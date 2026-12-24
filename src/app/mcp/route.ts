import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { tidyToolCalls } from "@/mcp/tidy";
import { actorFromBearer, rateLimit } from "@/lib/auth";
import { baseUrl } from "@/lib/http";
import { corsHeaders, hostAllowed, originAllowed, requestOrigin } from "@/lib/origin";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import { askPersonToConfirm, askPersonViaPage, capsFromInitialize, onlyResponses, rememberClientCaps, storeReplies } from "@/lib/mcp-elicit";
import { createTwiggyServer } from "@/mcp/server";

/**
 * The Twiggy MCP server: Streamable HTTP, stateless, one bearer token per user.
 * Each request builds a server bound to the caller, so one user can never reach another's cart.
 */
function originRefused(req: Request): Response | null {
  const origin = req.headers.get("origin");
  if (originAllowed(origin, [requestOrigin(req), baseUrl(req)])) return null;
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32003, message: "This origin may not call the Twiggy MCP server from a browser." }, id: null },
    { status: 403, headers: { vary: "Origin" } },
  );
}

async function handle(incoming: Request): Promise<Response> {
  let req = incoming;
  // Checked before anything else, as the Streamable HTTP transport requires.
  if (!hostAllowed(req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) {
    return Response.json({ jsonrpc: "2.0", error: { code: -32004, message: "This host name is not served by the Twiggy MCP server." }, id: null }, { status: 421 });
  }
  const refused = originRefused(req);
  if (refused) return refused;
  const cors = corsHeaders(req.headers.get("origin"));

  const actor = await actorFromBearer(req.headers.get("authorization"));
  if (!actor) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Missing or invalid bearer token. Get one from POST /api/eval/token or the Connect page." }, id: null },
      {
        status: 401,
        headers: {
          ...cors,
          "WWW-Authenticate": `Bearer realm="twiggy", resource_metadata="${baseUrl(req)}/.well-known/oauth-protected-resource"`,
        },
      },
    );
  }
  if (!(await rateLimit(`mcp:${actor.id}`, 240, 60_000))) {
    return Response.json({ jsonrpc: "2.0", error: { code: -32002, message: "Too many requests; slow down." }, id: null }, { status: 429, headers: cors });
  }

  // Read the body once: elicitation replies are stored, initialize capabilities remembered.
  let parsedBody: unknown;
  if (req.method === "POST") {
    const text = await req.text();
    try {
      parsedBody = tidyToolCalls(JSON.parse(text));
    } catch {
      parsedBody = undefined;
    }
    const replies = onlyResponses(parsedBody);
    if (replies) {
      // A client answering one of our elicitations; the call waiting for it may be on another instance.
      await storeReplies(actor.id, replies);
      return new Response(null, { status: 202, headers: cors });
    }
    const caps = capsFromInitialize(Array.isArray(parsedBody) ? parsedBody[0] : parsedBody);
    if (caps && actor.delegation) await rememberClientCaps(actor.delegation.tokenId, caps);
    if (parsedBody === undefined) req = new Request(req.url, { method: "POST", headers: req.headers, body: text });
  }

  // Clients that can show a form get an SSE response, so the server can ask the person directly
  // (₹2,000 second confirmation). Everyone else gets plain JSON, as before.
  const caps = actor.delegation?.clientCaps;
  const canElicitForm = !!caps?.elicitationForm;
  const canElicitUrl = !!caps?.elicitationUrl;
  const canElicit = canElicitForm || canElicitUrl;
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: any instance can serve any request
    enableJsonResponse: !canElicit,
  });
  const base = baseUrl(req);
  // One id for this request: on every tool call it logs, and back to the client as X-Request-Id.
  const requestId = (req.headers.get("x-request-id") ?? "").replace(/[^\w.-]/g, "").slice(0, 64) || `req_${crypto.randomUUID().slice(0, 12)}`;
  const server = createTwiggyServer(actor, {
    requestId,
    ...(canElicitUrl
      ? {
          askOnPage: (confirmationId, total, relatedRequestId) =>
            askPersonViaPage(
              (m) => transport.send(m as JSONRPCMessage, { relatedRequestId }),
              actor.id,
              confirmationId,
              {
                url: `${base}/approve/${encodeURIComponent(confirmationId)}`,
                message: `Approve this ₹${total.toLocaleString("en-IN")} Twiggy order on dabba. Only you can approve it there, signed in to your account.`,
              },
              { timeoutMs: Number(process.env.MCP_ELICIT_URL_TIMEOUT_MS ?? 100_000) },
            ),
        }
      : {}),
    ...(canElicitForm
      ? { askPerson: (form, relatedRequestId) => askPersonToConfirm((m) => transport.send(m as JSONRPCMessage, { relatedRequestId }), actor.id, form, { timeoutMs: Number(process.env.MCP_ELICIT_TIMEOUT_MS ?? 45_000) }) }
      : {}),
  });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req, parsedBody !== undefined ? { parsedBody } : undefined);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    res.headers.set("x-request-id", requestId);
    return res;
  } finally {
    // A JSON response is complete when returned, so the per-request server can go. An SSE
    // response is still being written (and may be waiting for the person); the transport closes
    // its stream when the last response is sent.
    if (!canElicit) void server.close();
  }
}

/** Long enough for a person to answer the ₹2,000 form (45 s) or approve on dabba's page (100 s). */
export const maxDuration = 120;

export const POST = handle;
export const GET = handle;
export const DELETE = handle;

/** CORS preflight: answered only for origins that may call /mcp at all. */
export function OPTIONS(req: Request) {
  const refused = originRefused(req);
  if (refused) return refused;
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}
