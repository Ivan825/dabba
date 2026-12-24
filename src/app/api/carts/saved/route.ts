import { body, withActor } from "@/lib/api";
import { deleteSavedCart, listSavedCarts, restoreSavedCart, saveCart } from "@/lib/commerce/saved-carts";
import { json } from "@/lib/http";

/**
 * Saved dabbas. GET lists them; POST {name} saves the cart now; POST {restore: id} puts one back
 * in the cart (through every cart check); DELETE {id} removes one.
 */
export const GET = withActor(async (_req, actor) => json({ saved: await listSavedCarts(actor) }));

export const POST = withActor(async (req, actor) => {
  const b = await body<{ name?: string; restore?: string }>(req);
  if (b.restore) return json(await restoreSavedCart(actor, b.restore));
  return json(await saveCart(actor, b.name ?? ""));
});

export const DELETE = withActor(async (req, actor) => {
  const b = await body<{ id?: string }>(req);
  await deleteSavedCart(actor, b.id ?? "");
  return json({ deleted: true });
});
