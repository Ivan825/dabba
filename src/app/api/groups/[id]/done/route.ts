import { clientIp, rateLimit } from "@/lib/auth";
import { markGuestDone } from "@/lib/commerce/groups";
import { errorResponse, json } from "@/lib/http";

/** POST {guest_name, done?}: a guest says they've finished picking (done: false takes it back). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await rateLimit(`group:${clientIp(req)}`, 30, 60_000))) return json({ error: "RATE_LIMITED", message: "Slow down a little." }, { status: 429 });
  try {
    const b = (await req.json().catch(() => ({}))) as { guest_name?: string; done?: boolean };
    return json(await markGuestDone((await params).id, b.guest_name ?? "", b.done !== false));
  } catch (e) {
    return errorResponse(e);
  }
}
