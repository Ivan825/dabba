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
  const p: Record<string, string> = type.includes("application/json")
    ? ((await req.json().catch(() => ({}))) as Record<string, string>)
    : Object.fromEntries(new URLSearchParams(await req.text()));
  // A client using HTTP Basic sends its client_id in the Authorization header, not the body.
  const basic = req.headers.get("authorization")?.match(/^Basic\s+(.+)$/i)?.[1];
  if (!p.client_id && basic) {
    const id = Buffer.from(basic, "base64").toString("utf8").split(":")[0];
    if (id) p.client_id = decodeURIComponent(id);
  }
  if (p.grant_type !== "authorization_code") {
    return json({ error: "unsupported_grant_type", error_description: "Only authorization_code is supported." }, { status: 400, headers: cors });
  }
  const r = await exchangeCode(p);
  if ("error" in r) return json(r, { status: 400, headers: cors });
  return json({ access_token: r.access_token, token_type: "Bearer", scope: "twiggy" }, { headers: { ...cors, "cache-control": "no-store" } });
}
