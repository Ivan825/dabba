import { runGenieTurn, type GenieEvent } from "@/agent/genie";
import { compatConfigured } from "@/agent/openai-compat";
import { currentLang } from "@/lib/i18n/server";
import { requestActor } from "@/lib/api";
import { rateLimit } from "@/lib/auth";
import { json } from "@/lib/http";

export const maxDuration = 120;

/** POST /api/genie {message, conversation_id?, voice?} → Server-Sent Events of the agent's turn. voice: true marks speech, which can't confirm an order. */
export async function POST(req: Request) {
  const actor = await requestActor(req);
  if (!actor) return json({ error: "UNAUTHENTICATED" }, { status: 401 });
  if (!(await rateLimit(`genie:${actor.id}`, 20, 60_000))) return json({ error: "RATE_LIMITED", message: "Slow down a little." }, { status: 429 });
  const { message, conversation_id, voice, confirms } = (await req.json().catch(() => ({}))) as { message?: string; conversation_id?: string; voice?: boolean; confirms?: string };
  if (!message?.trim()) return json({ error: "INVALID_INPUT", message: "message is required." }, { status: 400 });
  if (message.length > 4000) return json({ error: "INVALID_INPUT", message: "message is too long (4,000 characters at most)." }, { status: 400 });

  const lang = await currentLang(); // read now, while the request is in scope
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: GenieEvent) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {}
      };
      await runGenieTurn({ actor, conversationId: conversation_id, userText: message, emit, signal: req.signal, voice: voice === true, ...(typeof confirms === "string" ? { confirms: confirms.slice(0, 64) } : {}), basicOnly: !process.env.ANTHROPIC_API_KEY && !compatConfigured(), lang });
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
