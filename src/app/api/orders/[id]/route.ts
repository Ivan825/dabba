import { withActor } from "@/lib/api";
import { trackOrder } from "@/lib/commerce/orders";
import { json } from "@/lib/http";

export const GET = withActor<{ params: Promise<{ id: string }> }>(async (_req, actor, { params }) => json(await trackOrder(actor, (await params).id)));
