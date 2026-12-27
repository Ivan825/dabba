import Anthropic from "@anthropic-ai/sdk";
import { count } from "drizzle-orm";
import { budgetStatus } from "@/agent/budget";
import { GENIE_MODEL, compatModelActive, siteSpentTodayCents } from "@/agent/genie";
import { COMPAT, COMPAT_BACKUP, compatComplete, compatConfigured, probeBackup } from "@/agent/openai-compat";
import { db, schema } from "@/db";
import { json } from "@/lib/http";

/**
 * Liveness by default: never touches the database, so an uptime monitor pinging this every
 * minute cannot keep Neon's scale-to-zero compute awake (and burn the free plan's hours).
 * `?deep=1` also checks the database and that the catalogue is seeded.
 */
export async function GET(req: Request) {
  const base = { ok: true, genie: !!process.env.ANTHROPIC_API_KEY || compatConfigured(), version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev" };
  const params = new URL(req.url).searchParams;
  if (params.get("model") === "1") return json({ ...base, ...(await modelProbe()) });
  // `?model=backup`: the backup provider on its own (kept 30 minutes, like the main probe).
  if (params.get("model") === "backup") {
    if (!g.backupProbe || Date.now() - g.backupProbe.at > PROBE_TTL_MS) g.backupProbe = { at: Date.now(), result: await probeBackup() };
    return json({ ...base, backup: g.backupProbe.result, checked_at: new Date(g.backupProbe.at).toISOString() });
  }
  if (params.get("deep") !== "1") return json(base);
  const started = Date.now();
  try {
    const [[r], [d]] = await Promise.all([db.select({ n: count() }).from(schema.restaurants), db.select({ n: count() }).from(schema.dishes)]);
    const genie_budget = budgetStatus(await siteSpentTodayCents().catch(() => 0));
    return json({ ...base, ok: r.n === 120 && d.n === 3000, restaurants: r.n, dishes: d.n, db_ms: Date.now() - started, genie_budget, ...dbPlace() });
  } catch {
    return json({ ...base, ok: false, error: "database unreachable" }, { status: 503 });
  }
}

/**
 * Where the function and the database run (cloud regions only, never the host or credentials), so
 * a slow round trip can be traced to distance rather than code.
 */
function dbPlace() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "";
  const db_region = url.match(/\.((?:[a-z]+-)?[a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech/)?.[1] ?? (/localhost|127\.0\.0\.1/.test(url) ? "local" : "unknown");
  return { db_region, function_region: process.env.VERCEL_REGION ?? "local" };
}

/**
 * `?model=1`: does Genie's model answer right now? One tiny call, kept for 30 minutes per
 * instance, so the daily live check (and anyone polling) learns of an outage before a visitor does,
 * without running up cost.
 */
const PROBE_TTL_MS = 30 * 60_000;
const g = globalThis as unknown as { modelProbe?: { at: number; result: { model_ok: boolean; model_ms?: number; model_error?: string } }; backupProbe?: { at: number; result: Awaited<ReturnType<typeof probeBackup>> } };
async function modelProbe() {
  if (!process.env.ANTHROPIC_API_KEY && !compatConfigured()) return { model_ok: false, model_error: "no API key" };
  if (g.modelProbe && Date.now() - g.modelProbe.at < PROBE_TTL_MS) return { ...g.modelProbe.result, cached: true, checked_at: new Date(g.modelProbe.at).toISOString() };
  const started = Date.now();
  let result: { model_ok: boolean; model_ms?: number; model_error?: string };
  let model = GENIE_MODEL;
  try {
    if (compatModelActive()) throw new Error("use the OpenAI-compatible model");
    const msg = await new Anthropic({ timeout: 20_000, maxRetries: 0 }).messages.create({
      model: GENIE_MODEL,
      max_tokens: 64,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "Reply with the single word: ok" }],
    });
    result = { model_ok: msg.stop_reason !== "refusal" && msg.content.some((b) => b.type === "text"), model_ms: Date.now() - started };
  } catch (e) {
    result = { model_ok: false, model_error: (e as Error).name };
  }
  // Genie switches to the OpenAI-compatible model when Anthropic can't be used: check that one too.
  if (!result.model_ok && compatConfigured()) {
    model = COMPAT().model;
    const t0 = Date.now();
    try {
      const r = await compatComplete({ system: "Reply with the single word: ok", messages: [{ role: "user", content: "ok?" }], tools: [], maxTokens: 16 });
      if (r.provider === "backup") model = COMPAT_BACKUP().model; // name the model that really answered
      result = { model_ok: r.content.some((b) => b.type === "text"), model_ms: Date.now() - t0 };
    } catch (e) {
      result = { model_ok: false, model_error: `${(e as Error).message}`.slice(0, 80) };
    }
  }
  g.modelProbe = { at: Date.now(), result: { ...result, model } as typeof result };
  return { ...g.modelProbe.result, cached: false, checked_at: new Date(g.modelProbe.at).toISOString() };
}

