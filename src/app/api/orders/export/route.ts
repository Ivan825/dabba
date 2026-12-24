import { withPerson } from "@/lib/api";
import { ordersCsv } from "@/lib/account";

/** GET: every order as a CSV file. */
export const GET = withPerson(async (_req, actor) =>
  new Response(await ordersCsv(actor), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="dabba-orders.csv"', "cache-control": "no-store" } }),
);
