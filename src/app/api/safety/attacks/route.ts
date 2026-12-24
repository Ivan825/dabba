import { clientIp, rateLimit } from "@/lib/auth";
import { json } from "@/lib/http";
import { runLiveAttacks } from "@/lib/live-attacks";

export const maxDuration = 60;

/** Runs eight red-team attacks now, against the real tools, as a throwaway user. */
export async function POST(req: Request) {
  if (!(await rateLimit(`attacks:${clientIp(req)}`, 3, 10 * 60_000)) || !(await rateLimit("attacks:all", 60, 60 * 60_000))) {
    return json({ error: "RATE_LIMITED", message: "The attacks were run recently from here; try again in a few minutes." }, { status: 429 });
  }
  return json(await runLiveAttacks());
}
