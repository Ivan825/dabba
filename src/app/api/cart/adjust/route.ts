import { body, withActor } from "@/lib/api";
import { adjustPick, type AdjustGoal } from "@/lib/commerce/cart";
import { json } from "@/lib/http";

/** POST {dish_id, goal: "cheaper" | "faster" | "milder"} → the cart with that dish swapped. */
export const POST = withActor(async (req, actor) => {
  const { dish_id, goal } = await body<{ dish_id?: string; goal?: string }>(req);
  if (!dish_id || !["cheaper", "faster", "milder"].includes(goal ?? "")) return json({ error: "INVALID_INPUT", message: "dish_id and goal (cheaper, faster or milder) are required." }, { status: 400 });
  return json(await adjustPick(actor, dish_id, goal as AdjustGoal));
});
