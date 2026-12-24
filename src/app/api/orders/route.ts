import { body, withActor } from "@/lib/api";
import { listOrders, placeOrder } from "@/lib/commerce/orders";
import { json } from "@/lib/http";

export const GET = withActor(async (_req, actor) => json({ orders: await listOrders(actor, 20) }));

/** POST /api/orders {confirmation_id, acknowledgements?, step_up_code?} — places a previewed order (two calls above ₹2,000). */
export const POST = withActor(async (req, actor) =>
  json(await placeOrder(actor, await body<{ confirmation_id?: string; acknowledgements?: string[]; step_up_code?: string; payment?: string }>(req)), { status: 201 }),
);
