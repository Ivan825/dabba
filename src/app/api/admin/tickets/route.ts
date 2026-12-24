import { body, withRole } from "@/lib/api";
import { json } from "@/lib/http";
import { queue, staffCancelOrder, staffClose, staffReply } from "@/lib/support";

/** Staff support queue. GET ?status=open|answered|closed; POST {ticket_id, action: reply|close|cancel_order, body?, close?}. */
export const GET = withRole("staff", async (req, actor) => {
  const s = new URL(req.url).searchParams.get("status");
  return json({ tickets: await queue(actor, s === "answered" || s === "closed" ? s : "open") });
});

export const POST = withRole("staff", async (req, actor) => {
  const b = await body<{ ticket_id?: string; action?: string; body?: string; close?: boolean }>(req);
  const id = b.ticket_id ?? "";
  if (b.action === "reply") await staffReply(actor, id, b.body ?? "", b.close === true);
  else if (b.action === "close") await staffClose(actor, id);
  else if (b.action === "cancel_order") return json(await staffCancelOrder(actor, id, b.body ?? ""));
  else return json({ error: "INVALID_INPUT", message: "action is reply, close or cancel_order." }, { status: 400 });
  return json({ ok: true });
});
