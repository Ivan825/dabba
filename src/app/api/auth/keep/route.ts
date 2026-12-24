import { body, withPerson } from "@/lib/api";
import { keepGuest } from "@/lib/account";
import { json } from "@/lib/http";

/** POST {name, email, password}: keep this guest as a real account, with everything in it. */
export const POST = withPerson(async (req, actor) => json(await keepGuest(actor, await body<{ name?: string; email?: string; password?: string }>(req))));
