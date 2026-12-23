import { body, withPerson } from "@/lib/api";
import { actOnRun } from "@/lib/commerce/meals";
import { json } from "@/lib/http";

/** POST {action: "order_now" | "skip"} for one planned meal. */
export const POST = withPerson<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  const { action } = await body<{ action?: string }>(req);
  if (action !== "order_now" && action !== "skip") return json({ error: "INVALID_INPUT", message: 'action must be "order_now" or "skip".' }, { status: 400 });
  return json(await actOnRun(actor, (await params).id, action));
});
