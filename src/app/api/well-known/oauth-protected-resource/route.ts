import { baseUrl, json } from "@/lib/http";
import { protectedResource } from "@/lib/oauth";

/** RFC 9728 protected-resource metadata for /mcp. */
export function GET(req: Request) {
  return json(protectedResource(baseUrl(req)), { headers: { "access-control-allow-origin": "*" } });
}
