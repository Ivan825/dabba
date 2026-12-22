import { body, withActor } from "@/lib/api";
import { listOrders, placeOrder } from "@/lib/commerce/orders";
import { json } from "@/lib/http";

export const GET = withActor(async (_req, actor) => json({ orders: await listOrders(actor, 20) }));

/** POST /api/orders {confirmation_id, acknowledgements?} — places a previewed order. */
export const POST = withActor(async (req, actor) =>
  json(await placeOrder(actor, await body<{ confirmation_id?: string; acknowledgements?: string[] }>(req)), { status: 201 }),
);
