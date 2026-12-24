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

/**
 * For the person's own pages only (chat history, activity, ratings, order again): an assistant's
 * token is refused, so one assistant can't read the chats or another assistant's calls, or
 * change what Genie learns about the person.
 */
export function withPerson<C>(fn: (req: Request, actor: Actor, ctx: C) => Promise<Response>) {
  return withActor<C>(async (req, actor, ctx) => {
    if (actor.delegation) return json({ error: "FORBIDDEN", message: "This is for the person on dabba, not for an assistant's token." }, { status: 403 });
    return fn(req, actor, ctx);
  });
}

export async function body<T = Record<string, unknown>>(req: Request): Promise<T> {
  return (await req.json().catch(() => ({}))) as T;
}

/** Staff, partner and rider pages: the person themselves with that role, never an assistant's token. */
export function withRole<C>(role: "staff" | "partner" | "rider", fn: (req: Request, actor: Actor, ctx: C) => Promise<Response>) {
  return withPerson<C>(async (req, actor, ctx) => {
    if (actor.role !== role) return json({ error: "FORBIDDEN", message: `This is for dabba ${role} accounts.` }, { status: 403 });
    return fn(req, actor, ctx);
  });
}
