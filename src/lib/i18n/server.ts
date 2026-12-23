import { cookies } from "next/headers";
import { isLang, translate, type Key, type Lang } from "./dictionary";

export const LANG_COOKIE = "dabba_lang";

/** The language the person picked (a cookie), or English. */
export async function currentLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "en";
}

/** A translator bound to the person's language, for server components. */
export async function getT() {
  const lang = await currentLang();
  return (key: Key, vars?: Record<string, string>) => translate(lang, key, vars);
}
