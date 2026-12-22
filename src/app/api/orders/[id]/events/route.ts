import { requestActor } from "@/lib/api";
import { trackOrder } from "@/lib/commerce/orders";
import { json } from "@/lib/http";

export const maxDuration = 300;

/**
 * Live order tracking over Server-Sent Events. Sends the order whenever its status changes,
 * and closes once it is delivered or cancelled (or after five minutes; the browser reconnects).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requestActor(req);
  if (!actor) return json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const { id } = await params;
  await trackOrder(actor, id).catch(() => null);

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let last = "";
      const started = Date.now();
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        while (!req.signal.aborted && Date.now() - started < 290_000) {
          const o = await trackOrder(actor, id);
          const key = `${o.status}:${o.minutes_remaining}`;
          if (key !== last) {
            send("order", o);
            last = key;
          } else {
            controller.enqueue(enc.encode(": ping\n\n"));
          }
          if (o.status === "DELIVERED" || o.status === "CANCELLED") break;
          await new Promise((r) => setTimeout(r, 2000));
        }
      } catch {
        send("error", { message: "Order not found." });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" } });
}
