import { body, withActor } from "@/lib/api";
import { cancelOrder } from "@/lib/commerce/orders";
import { json } from "@/lib/http";

export const POST = withActor<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  const { reason } = await body<{ reason?: string }>(req);
  return json(await cancelOrder(actor, (await params).id, reason));
});
