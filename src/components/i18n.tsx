"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";
import { LANGS, type Key, type Lang } from "@/lib/i18n/dictionary";

const Ctx = createContext<{ lang: Lang; dict: Record<Key, string> } | null>(null);

export function LangProvider({ lang, dict, children }: { lang: Lang; dict: Record<Key, string>; children: React.ReactNode }) {
  return <Ctx.Provider value={{ lang, dict }}>{children}</Ctx.Provider>;
}

/** t("greet", { name }) in the person's language; English outside a provider. */
export function useT() {
  const c = useContext(Ctx);
  return (key: Key, vars: Record<string, string> = {}) => (c?.dict[key] ?? key).replace(/\{(\w+)\}/g, (_m, k: string) => vars[k] ?? "");
}

export function useLang(): Lang {
  return useContext(Ctx)?.lang ?? "en";
}

/** Every scheduled language of India, each named in its own script. */
export function LanguagePicker() {
  const router = useRouter();
  const lang = useLang();
  const t = useT();
  return (
    <label className="flex items-center" title={t("translated")}>
      <span className="sr-only">{t("language")}</span>
      <span aria-hidden className="mr-1 text-sm">🌐</span>
      <select
        className="max-w-[7.5rem] rounded-full border-2 border-ink bg-white px-2 py-1 text-xs font-bold"
        value={lang}
        onChange={(e) => {
          document.cookie = `dabba_lang=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}
