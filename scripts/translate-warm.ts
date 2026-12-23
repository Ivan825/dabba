/**
 * Translate the main pages ahead of time, so the first visitor in a language doesn't wait.
 *
 *   BASE_URL=https://dabba-lake.vercel.app pnpm translate:warm            # every language
 *   LANGS=hi,ta BASE_URL=… pnpm translate:warm
 *
 * Signs in as a throwaway guest (no password), loads each page in each language, takes the page's
 * visible text the way the browser does (not scripts, code or anything marked translate="no"), and
 * sends what is still English through the site's own /api/translate, which keeps every translation.
 */
import { LANGS as ALL } from "@/lib/i18n/dictionary";

const BASE = (process.env.BASE_URL ?? "https://dabba-lake.vercel.app").replace(/\/$/, "");
const LANGS = (process.env.LANGS ?? ALL.map((l) => l.code).filter((c) => c !== "en").join(",")).split(",");
const PAGES = ["/", "/safety", "/connect", "/evals", "/play", "/login", "/signup", "/verify", "/app", "/browse", "/orders", "/meals", "/profile", "/checkout"];
const PARALLEL = Number(process.env.PARALLEL ?? 3);

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)));

/** Visible English text and translatable attributes of one page's HTML. */
export function pageStrings(html: string): string[] {
  let body = html.replace(/<(script|style|noscript|code|pre|kbd|samp|textarea|select|svg)\b[\s\S]*?<\/\1>/gi, " ");
  // Anything marked translate="no" (innermost first, a few times for nesting).
  for (let i = 0; i < 4; i++) body = body.replace(/<([a-z0-9]+)\b[^>]*\btranslate="no"[^>]*>(?:(?!<\1\b)[\s\S])*?<\/\1>/gi, " ");
  const out = new Set<string>();
  for (const m of body.matchAll(/\b(?:placeholder|title|aria-label)="([^"]+)"/g)) out.add(decode(m[1]).trim());
  for (const part of body.split(/<[^>]+>/)) out.add(decode(part).replace(/\s+/g, " ").trim());
  return [...out].filter((s) => s.length >= 2 && s.length <= 400 && /[A-Za-z]{2}/.test(s));
}

async function guestCookie() {
  const r = await fetch(`${BASE}/api/auth/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
}

async function warm(lang: string, session: string) {
  const strings = new Set<string>();
  for (const page of PAGES) {
    const r = await fetch(BASE + page, { headers: { cookie: `${session}; dabba_lang=${lang}` } });
    if (r.ok) for (const s of pageStrings(await r.text())) strings.add(s);
  }
  const all = [...strings];
  let made = 0;
  for (let i = 0; i < all.length; i += 40) {
    const r = await fetch(`${BASE}/api/translate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang, strings: all.slice(i, i + 40) }) });
    if (r.status === 429) {
      await new Promise((res) => setTimeout(res, 30_000));
      i -= 40;
      continue;
    }
    const j = r.ok ? ((await r.json()) as { translations?: Record<string, string> }) : {};
    made += Object.keys(j.translations ?? {}).length;
  }
  console.log(`${lang.padEnd(4)} ${made}/${all.length} strings translated`);
}

if (process.argv[1]?.endsWith("translate-warm.ts")) {
  const session = await guestCookie();
  const queue = [...LANGS];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let l = queue.shift(); l; l = queue.shift()) await warm(l, session);
    }),
  );
}
