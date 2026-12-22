import { json } from "@/lib/http";
import { jwks } from "@/lib/receipts";

/** Public keys for verifying dabba checkouts and receipts (served at /.well-known/jwks.json). */
export async function GET() {
  return json(await jwks(), { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
}
