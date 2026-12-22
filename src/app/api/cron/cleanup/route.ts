import { json } from "@/lib/http";
import { cleanupThrowaways } from "@/lib/cleanup";

/** Daily Vercel cron (see vercel.json). Authorised by CRON_SECRET when set, else only Vercel's cron agent. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret ? req.headers.get("authorization") === `Bearer ${secret}` : (req.headers.get("user-agent") ?? "").startsWith("vercel-cron/");
  if (!ok) return json({ error: "FORBIDDEN" }, { status: 403 });
  return json(await cleanupThrowaways());
}
