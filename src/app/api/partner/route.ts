import { body, withRole } from "@/lib/api";
import { json } from "@/lib/http";
import { partnerMenu, partnerOrders, partnerSetSoldOut } from "@/lib/partner";

/** Partner board data (GET: today's orders and the menu); POST {dish_id, sold_out} marks a dish. */
export const GET = withRole("partner", async (_req, actor) => json({ orders: await partnerOrders(actor), menu: await partnerMenu(actor) }));
export const POST = withRole("partner", async (req, actor) => {
  const b = await body<{ dish_id?: string; sold_out?: boolean }>(req);
  return json(await partnerSetSoldOut(actor, b.dish_id ?? "", b.sold_out !== false));
});
