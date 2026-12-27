import { clientIp, rateLimit } from "@/lib/auth";
import { json } from "@/lib/http";
import { exchangeCode } from "@/lib/oauth";

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, authorization" };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "POST" } });
}

/** Token endpoint: authorization_code + PKCE. Accepts form-encoded or JSON bodies. */
export async function POST(req: Request) {
  if (!(await rateLimit(`oauth-token:${clientIp(req)}`, 60, 60_000))) return json({ error: "slow_down" }, { status: 429, headers: cors });
  const type = req.headers.get("content-type") ?? "";
  const body: unknown = type.includes("application/json") ? await req.json().catch(() => ({})) : Object.fromEntries(new URLSearchParams(await req.text()));
  // A JSON body that isn't an object (null, a list, a number) is an empty request, never a crash.
  const p: Record<string, string> = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, string>) : {};
  // A client using HTTP Basic sends its client_id in the Authorization header, not the body.
  // RFC 6749 form-encodes the id before base64; a client that doesn't (a URL client_id has colons) is
  // read up to the last colon. Bad encoding is a 400, never a crash.
  const basic = req.headers.get("authorization")?.match(/^Basic\s+(.+)$/i)?.[1];
  if (!p.client_id && basic) {
    const raw = Buffer.from(basic, "base64").toString("utf8");
    const id = raw.includes(":") ? raw.slice(0, raw.lastIndexOf(":")) : raw;
    try {
      if (id) p.client_id = decodeURIComponent(id);
    } catch {
      return json({ error: "invalid_client", error_description: "The client_id in the Authorization header is not valid." }, { status: 400, headers: cors });
    }
  }
  // Every field is a single string; an array or object is a malformed request.
  for (const k of ["code", "client_id", "redirect_uri", "code_verifier", "grant_type"]) {
    if (p[k] !== undefined && typeof p[k] !== "string") return json({ error: "invalid_request", error_description: `${k} must be a string.` }, { status: 400, headers: cors });
  }
  if (p.grant_type !== "authorization_code") {
    return json({ error: "unsupported_grant_type", error_description: "Only authorization_code is supported." }, { status: 400, headers: cors });
  }
  const r = await exchangeCode(p);
  if ("error" in r) return json(r, { status: 400, headers: cors });
  return json({ access_token: r.access_token, token_type: "Bearer", scope: "twiggy" }, { headers: { ...cors, "cache-control": "no-store" } });
}
