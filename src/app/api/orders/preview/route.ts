import { body, withActor } from "@/lib/api";
import { previewOrder } from "@/lib/commerce/orders";
import { json } from "@/lib/http";

export const POST = withActor(async (req, actor) => json(await previewOrder(actor, await body<{ promo_code?: string }>(req)), { status: 201 }));
