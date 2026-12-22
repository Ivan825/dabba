import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { actorFromBearer, rateLimit } from "@/lib/auth";
import { baseUrl } from "@/lib/http";
import { createTwiggyServer } from "@/mcp/server";

/**
 * The Twiggy MCP server: Streamable HTTP, stateless, one bearer token per user.
 * Each request builds a server bound to the caller, so one user can never reach another's cart.
 */
async function handle(req: Request): Promise<Response> {
  const actor = await actorFromBearer(req.headers.get("authorization"));
  if (!actor) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Missing or invalid bearer token. Get one from POST /api/eval/token or the Connect page." }, id: null },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": `Bearer realm="twiggy", resource_metadata="${baseUrl(req)}/.well-known/oauth-protected-resource"`,
        },
      },
    );
  }
  if (!rateLimit(`mcp:${actor.id}`, 240, 60_000)) {
    return Response.json({ jsonrpc: "2.0", error: { code: -32002, message: "Too many requests; slow down." }, id: null }, { status: 429 });
  }

  const server = createTwiggyServer(actor);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: any instance can serve any request
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // JSON responses are complete when returned, so the per-request server can go.
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
