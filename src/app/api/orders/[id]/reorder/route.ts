import { withActor } from "@/lib/api";
import { reorder } from "@/lib/commerce/reorder";
import { json } from "@/lib/http";

/** Put a past order's dishes back in the cart (today's rules apply). Places nothing. */
export const POST = withActor<{ params: Promise<{ id: string }> }>(async (_req, actor, { params }) => json(await reorder(actor, (await params).id)));
