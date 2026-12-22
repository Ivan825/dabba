import { withActor } from "@/lib/api";
import { previewOrder } from "@/lib/commerce/orders";
import { json } from "@/lib/http";

export const POST = withActor(async (_req, actor) => json(await previewOrder(actor), { status: 201 }));
