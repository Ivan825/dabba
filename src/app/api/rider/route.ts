import { body, withRole } from "@/lib/api";
import { json } from "@/lib/http";
import { handOver, riderDeliveries, takeDelivery } from "@/lib/rider";

/** Rider: GET deliveries in your city; POST {order_id, action: take|hand_over, pin?}. */
export const GET = withRole("rider", async (_req, actor) => json({ deliveries: await riderDeliveries(actor) }));
export const POST = withRole("rider", async (req, actor) => {
  const b = await body<{ order_id?: string; action?: string; pin?: string }>(req);
  if (b.action === "take") return json(await takeDelivery(actor, b.order_id ?? ""));
  if (b.action === "hand_over") return json(await handOver(actor, b.order_id ?? "", b.pin ?? ""));
  return json({ error: "INVALID_INPUT", message: "action is take or hand_over." }, { status: 400 });
});
