import { clientIp, rateLimit } from "@/lib/auth";
import { addGroupItem } from "@/lib/commerce/groups";
import { errorResponse, json } from "@/lib/http";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await rateLimit(`group:${clientIp(req)}`, 30, 60_000))) return json({ error: "RATE_LIMITED", message: "Slow down a little." }, { status: 429 });
  try {
    const b = (await req.json().catch(() => ({}))) as { guest_name?: string; dish_id?: string; quantity?: number; diet?: string; allergens?: string[] };
    const q = Number(b.quantity ?? 1);
    if (!Number.isInteger(q) || q < 1 || q > 10) return json({ error: "QUANTITY_INVALID", message: "1 to 10 per add." }, { status: 400 });
    return json(await addGroupItem((await params).id, { guest_name: b.guest_name ?? "", dish_id: b.dish_id ?? "", quantity: q, diet: b.diet, allergens: b.allergens }));
  } catch (e) {
    return errorResponse(e);
  }
}
