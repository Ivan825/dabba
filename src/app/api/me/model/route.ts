import { z } from "zod";
import { body, withPerson } from "@/lib/api";
import { baseUrl, json } from "@/lib/http";
import { ownModelAvailable, ownModelSummary, PRESETS, removeOwnModel, saveOwnModel } from "@/lib/own-model";

/**
 * GET/PUT/DELETE /api/me/model: the person's own model key. Only from their browser session (never
 * an assistant's token), same-origin, and only for known providers: the server calls the
 * provider's address, so a free-form URL would let anyone point it at internal hosts.
 */
const Put = z.object({ provider: z.enum(Object.keys(PRESETS) as [string, ...string[]]), model: z.string().trim().min(1).max(100), key: z.string().trim().min(8).max(300) });

const sameOrigin = (req: Request) => {
  const origin = req.headers.get("origin");
  const base = baseUrl(req);
  return !origin || origin === base || base.startsWith(origin);
};

export const GET = withPerson(async (_req, actor) => json({ available: ownModelAvailable(), providers: PRESETS, current: await ownModelSummary(actor.id) }));

export const PUT = withPerson(async (req, actor) => {
  if (req.headers.get("authorization") || !sameOrigin(req)) return json({ error: "FORBIDDEN", message: "Set your own key from your own browser, signed in." }, { status: 403 });
  if (!ownModelAvailable()) return json({ error: "UNAVAILABLE", message: "This server can't store keys safely (no DATA_KEY), so this option is off." }, { status: 503 });
  const parsed = Put.safeParse(await body(req));
  if (!parsed.success) return json({ error: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Choose a provider, a model and a key." }, { status: 400 });
  await saveOwnModel(actor.id, { key: parsed.data.key, model: parsed.data.model, baseUrl: PRESETS[parsed.data.provider].baseUrl });
  return json({ saved: true, current: await ownModelSummary(actor.id) });
});

export const DELETE = withPerson(async (req, actor) => {
  if (req.headers.get("authorization") || !sameOrigin(req)) return json({ error: "FORBIDDEN" }, { status: 403 });
  await removeOwnModel(actor.id);
  return json({ removed: true });
});
