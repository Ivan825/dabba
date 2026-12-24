import { clientIp, rateLimit } from "@/lib/auth";
import { json } from "@/lib/http";
import { verifyJwt } from "@/lib/receipts";

/** POST {token} → whether it is a genuine dabba checkout or receipt, and what it says. */
export async function POST(req: Request) {
  if (!(await rateLimit(`verify:${clientIp(req)}`, 60, 60_000))) return json({ error: "RATE_LIMITED" }, { status: 429 });
  const { token } = (await req.json().catch(() => ({}))) as { token?: string };
  if (!token || token.split(".").length !== 3) return json({ valid: false, error: "Paste a dabba checkout or receipt token (three dot-separated parts)." }, { status: 400 });
  try {
    const { payload, header } = await verifyJwt(token.trim());
    return json({ valid: true, type: header.typ, kid: header.kid, claims: payload });
  } catch (e) {
    return json({ valid: false, error: (e as Error).message });
  }
}
