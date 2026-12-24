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
    <label className="relative flex items-center" title={t("translated")}>
      <span className="sr-only">{t("language")}</span>
      {/* Our own chevron with room around it: the browser's arrow sat flush against the edge. */}
      <select
        className="max-w-[4.75rem] cursor-pointer appearance-none truncate rounded-full border-2 border-ink bg-white py-1 pr-5 pl-2 text-xs font-bold sm:max-w-[8rem] sm:pl-3 sm:pr-7"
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
      <svg aria-hidden="true" viewBox="0 0 12 12" className="pointer-events-none absolute right-1.5 h-2.5 w-2.5 sm:right-2.5">
        <path d="M2 4.5 6 8l4-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}
