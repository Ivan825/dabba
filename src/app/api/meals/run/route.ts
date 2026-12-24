import { clientIp, rateLimit } from "@/lib/auth";
import { processDueRuns } from "@/lib/commerce/meals";
import { errorResponse, json } from "@/lib/http";

/**
 * Places the meals whose time has come. Called every few minutes by a scheduled job. It needs no
 * secret: it only acts on meals people planned, once their time is due, and each is claimed once,
 * so calling it early or often changes nothing. Rate-limited as a speed bump.
 */
export async function POST(req: Request) {
  if (!(await rateLimit(`meals-run:${clientIp(req)}`, 12, 60_000))) return json({ error: "RATE_LIMITED", message: "Too many calls; try again in a minute." }, { status: 429 });
  try {
    const r = await processDueRuns();
    return json({ processed: r.processed, placed: r.results.filter((x) => x.status === "placed").length, held: r.results.filter((x) => x.status === "needs_you").length });
  } catch (e) {
    return errorResponse(e);
  }
}
