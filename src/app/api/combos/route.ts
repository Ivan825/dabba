import { withActor } from "@/lib/api";
import { combosFor } from "@/lib/commerce/combos";
import { json } from "@/lib/http";

/** GET /api/combos?people=4&budget=1000[&cuisine=…]: the best three safe combos that fit. */
export const GET = withActor(async (req, actor) => {
  const q = new URL(req.url).searchParams;
  return json({ combos: await combosFor(actor, { people: Number(q.get("people")), budget: Number(q.get("budget")), cuisine: q.get("cuisine") ?? undefined }) });
});
