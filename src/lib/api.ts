import { actorFromBearer, currentActor } from "@/lib/auth";
import type { Actor } from "@/lib/commerce/users";
import { errorResponse, json } from "@/lib/http";

/** Session cookie (the web app) or bearer token (scripts and other clients). */
export async function requestActor(req: Request): Promise<Actor | null> {
  return req.headers.get("authorization") ? actorFromBearer(req.headers.get("authorization")) : currentActor();
}

/** Wrap a handler that needs a signed-in person. */
export function withActor<C>(fn: (req: Request, actor: Actor, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    try {
      const actor = await requestActor(req);
      if (!actor) return json({ error: "UNAUTHENTICATED", message: "Sign in, or send Authorization: Bearer <token>." }, { status: 401 });
      return await fn(req, actor, ctx);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  return (await req.json().catch(() => ({}))) as T;
}
