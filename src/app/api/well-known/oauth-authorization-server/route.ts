import { baseUrl, json } from "@/lib/http";
import { metadata } from "@/lib/oauth";

/** RFC 8414 metadata, served at /.well-known/oauth-authorization-server (see next.config rewrites). */
export function GET(req: Request) {
  return json(metadata(baseUrl(req)), { headers: { "access-control-allow-origin": "*" } });
}
