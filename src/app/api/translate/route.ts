import { clientIp, rateLimit } from "@/lib/auth";
import { translateStrings } from "@/lib/i18n/auto";
import { errorResponse, json } from "@/lib/http";

/**
 * POST {lang, strings} → {translations}: the website's own text in the chosen language (kept once
 * made). Open to visitors who aren't signed in, since the public pages are translated too; limited
 * per address, per request (120 strings of up to 400 characters) and per day across the site.
 */
export async function POST(req: Request) {
  if (!(await rateLimit(`translate:${clientIp(req)}`, 40, 60_000))) return json({ error: "RATE_LIMITED", message: "Too many requests; try again in a minute." }, { status: 429 });
  try {
    const { lang, strings } = (await req.json().catch(() => ({}))) as { lang?: string; strings?: unknown };
    return json(await translateStrings(lang ?? "", strings));
  } catch (e) {
    return errorResponse(e);
  }
}
