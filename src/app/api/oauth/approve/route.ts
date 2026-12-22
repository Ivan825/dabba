import { currentActor } from "@/lib/auth";
import { baseUrl } from "@/lib/http";
import { getClient, issueCode } from "@/lib/oauth";

/** The consent form posts here. Same-origin only; issues a code and redirects back to the client. */
export async function POST(req: Request) {
  const base = baseUrl(req);
  const origin = req.headers.get("origin");
  if (origin && origin !== base && !base.startsWith(origin)) return new Response("Cross-origin consent is not allowed.", { status: 403 });
  const actor = await currentActor();
  if (!actor) return new Response("Sign in first.", { status: 401 });
  const f = await req.formData();
  const get = (k: string) => String(f.get(k) ?? "");
  const client = await getClient(get("client_id"));
  const redirectUri = get("redirect_uri");
  if (!client || !client.redirectUris.includes(redirectUri)) return new Response("Unknown client or redirect URI.", { status: 400 });
  const target = new URL(redirectUri);
  if (get("state")) target.searchParams.set("state", get("state"));
  if (get("decision") !== "allow") {
    target.searchParams.set("error", "access_denied");
    return Response.redirect(target.toString(), 303);
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(get("code_challenge"))) return new Response("Invalid PKCE challenge.", { status: 400 });
  const code = await issueCode(client.id, actor.id, redirectUri, get("code_challenge"));
  target.searchParams.set("code", code);
  target.searchParams.set("iss", base);
  return Response.redirect(target.toString(), 303);
}
