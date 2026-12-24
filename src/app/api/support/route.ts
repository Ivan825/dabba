import { body, withPerson } from "@/lib/api";
import { json } from "@/lib/http";
import { customerReply, myTickets, openTicket } from "@/lib/support";

/** The person's help requests: GET lists, POST {subject, body, order_id?} opens, PUT {ticket_id, body} adds a message. */
export const GET = withPerson(async (_req, actor) => json({ tickets: await myTickets(actor) }));
export const POST = withPerson(async (req, actor) => json(await openTicket(actor, await body(req)), { status: 201 }));
export const PUT = withPerson(async (req, actor) => {
  const b = await body<{ ticket_id?: string; body?: string }>(req);
  await customerReply(actor, b.ticket_id ?? "", b.body ?? "");
  return json({ ok: true });
});
