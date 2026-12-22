import { body, withActor } from "@/lib/api";
import { createGroup } from "@/lib/commerce/groups";
import { baseUrl, json } from "@/lib/http";

/** POST /api/groups {restaurant_id} → a shareable group-order link. */
export const POST = withActor(async (req, actor) => {
  const { restaurant_id } = await body<{ restaurant_id?: string }>(req);
  const g = await createGroup(actor, restaurant_id ?? "");
  return json({ ...g, url: `${baseUrl(req)}/g/${g.id}` }, { status: 201 });
});
