import { groupView } from "@/lib/commerce/groups";
import { errorResponse, json } from "@/lib/http";

/** Public: anyone with the link can see the group. Guests pass their own diet and allergies. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const q = new URL(req.url).searchParams;
    return json(await groupView((await params).id, { diet: q.get("diet") ?? undefined, allergens: q.getAll("allergens").flatMap((s) => s.split(",")).filter(Boolean) }));
  } catch (e) {
    return errorResponse(e);
  }
}
