import { body, withActor } from "@/lib/api";
import { addToCart, clearCart, viewCart, type AddToCartInput } from "@/lib/commerce/cart";
import { json } from "@/lib/http";

export const GET = withActor(async (_req, actor) => json(await viewCart(actor)));

/** POST /api/cart {dish_id, quantity?, mode?: "add"|"set", replace_cart?, avoid_allergens?, max_total?} */
export const POST = withActor(async (req, actor) => json(await addToCart(actor, await body<AddToCartInput>(req), "rest:cart")));

export const DELETE = withActor(async (_req, actor) => {
  await clearCart(actor);
  return json(await viewCart(actor));
});
