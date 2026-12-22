import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { actorFromBearer, rateLimit } from "@/lib/auth";
import { baseUrl } from "@/lib/http";
import { corsHeaders, originAllowed, requestOrigin } from "@/lib/origin";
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

async function handle(req: Request): Promise<Response> {
  // Checked before anything else, as the Streamable HTTP transport requires.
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
  if (!rateLimit(`mcp:${actor.id}`, 240, 60_000)) {
    return Response.json({ jsonrpc: "2.0", error: { code: -32002, message: "Too many requests; slow down." }, id: null }, { status: 429, headers: cors });
  }

  const server = createTwiggyServer(actor);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: any instance can serve any request
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  } finally {
    // JSON responses are complete when returned, so the per-request server can go.
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;

/** CORS preflight: answered only for origins that may call /mcp at all. */
export function OPTIONS(req: Request) {
  const refused = originRefused(req);
  if (refused) return refused;
  return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("origin")) });
}
