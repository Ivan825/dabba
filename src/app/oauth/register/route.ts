import { clientIp, rateLimit } from "@/lib/auth";
import { json } from "@/lib/http";
import { registerClient, validRedirectUri } from "@/lib/oauth";

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "POST" } });
}

/** Dynamic client registration (RFC 7591). Public clients only; PKCE is required at /oauth/authorize. */
export async function POST(req: Request) {
  if (!(await rateLimit(`oauth-register:${clientIp(req)}`, 30, 60_000))) return json({ error: "slow_down" }, { status: 429, headers: cors });
  const b = (await req.json().catch(() => ({}))) as { client_name?: string; redirect_uris?: unknown };
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (uris.length === 0 || uris.length > 10 || !uris.every(validRedirectUri)) {
    return json({ error: "invalid_redirect_uri", error_description: "redirect_uris must be https (or loopback http) URLs." }, { status: 400, headers: cors });
  }
  const clientId = await registerClient(String(b.client_name ?? "MCP client"), uris);
  return json(
    {
      client_id: clientId,
      client_name: b.client_name ?? "MCP client",
      redirect_uris: uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
    },
    { status: 201, headers: cors },
  );
}
