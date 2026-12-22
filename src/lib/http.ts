import { CommerceError, HTTP_STATUS } from "@/lib/commerce/errors";

export function json(data: unknown, init: ResponseInit = {}) {
  return Response.json(data, { ...init, headers: { "cache-control": "no-store", ...(init.headers ?? {}) } });
}

/** Turn a thrown error into a JSON response; business refusals keep their code and remedy. */
export function errorResponse(e: unknown) {
  if (e instanceof CommerceError) return json(e.toJSON(), { status: HTTP_STATUS[e.code] });
  console.error(e);
  return json({ error: "INTERNAL", message: "Something went wrong." }, { status: 500 });
}

export function baseUrl(req: Request) {
  const env = process.env.APP_URL?.replace(/\/$/, "");
  if (env && !env.includes("localhost")) return env;
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}`;
}
