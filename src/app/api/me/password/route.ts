import { cookies } from "next/headers";
import { body, withPerson } from "@/lib/api";
import { changePassword } from "@/lib/account";
import { SESSION_COOKIE } from "@/lib/auth";
import { sha256 } from "@/lib/ids";
import { json } from "@/lib/http";

/** PUT {current, next}: change the password (the current one is required); other devices are signed out. */
export const PUT = withPerson(async (req, actor) => {
  const b = await body<{ current?: string; next?: string }>(req);
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return json(await changePassword(actor, b.current ?? "", b.next ?? "", token ? sha256(token) : undefined));
});
