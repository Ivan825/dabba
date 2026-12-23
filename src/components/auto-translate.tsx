"use client";

import { useEffect } from "react";
import type { Lang } from "@/lib/i18n/dictionary";

/** Never translated: code, form values, the chat itself, and anything marked translate="no". */
const SKIP = "script,style,noscript,code,pre,kbd,samp,textarea,select,option,svg,[translate=no],[contenteditable=true]";
const ATTRS = ["placeholder", "title", "aria-label"] as const;
const hasEnglish = (s: string) => /[A-Za-z]{2}/.test(s) && /\p{L}/u.test(s);

/**
 * Translates whatever English is still on the page into the chosen language: the hand-written
 * dictionary covers the core screens, this covers the rest. Text is sent to /api/translate in
 * batches, answers are kept for the session, and new content (a chat reply, an opened menu) is
 * translated as it appears. Nothing happens in English.
 */
export function AutoTranslate({ lang }: { lang: Lang }) {
  useEffect(() => {
    if (lang === "en") return;
    const key = `dabba_tr_${lang}`;
    const cache: Record<string, string> = (() => {
      try {
        return JSON.parse(sessionStorage.getItem(key) ?? "{}");
      } catch {
        return {};
      }
    })();
    const made = new Set(Object.values(cache));
    const asked = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let stopped = false;

    const skipped = (el: Element | null) => !el || !!el.closest(SKIP);

    /** Swap in what is known; return what still needs translating. */
    const pass = () => {
      const want = new Set<string>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const raw = n.nodeValue ?? "";
        const text = raw.trim();
        if (!text || made.has(text) || !hasEnglish(text) || skipped(n.parentElement)) continue;
        if (cache[text]) n.nodeValue = raw.replace(text, cache[text]);
        else if (!asked.has(text)) want.add(text);
      }
      for (const attr of ATTRS) {
        for (const el of document.body.querySelectorAll(`[${attr}]`)) {
          if (el.closest("[translate=no],code,pre")) continue;
          const v = (el.getAttribute(attr) ?? "").trim();
          if (!v || made.has(v) || !hasEnglish(v)) continue;
          if (cache[v]) el.setAttribute(attr, cache[v]);
          else if (!asked.has(v)) want.add(v);
        }
      }
      return [...want];
    };

    const run = async () => {
      if (busy || stopped) return;
      busy = true;
      try {
        let want = pass();
        while (want.length && !stopped) {
          // Small batches, three at a time: the page fills in as each comes back.
          const batches = [want.slice(0, 40), want.slice(40, 80), want.slice(80, 120)].filter((b) => b.length);
          batches.flat().forEach((s) => asked.add(s));
          await Promise.all(
            batches.map(async (batch) => {
              const r = await fetch("/api/translate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang, strings: batch }) }).catch(() => null);
              const j = r?.ok ? ((await r.json()) as { translations?: Record<string, string> }) : {};
              for (const [src, out] of Object.entries(j.translations ?? {})) {
                cache[src] = out;
                made.add(out);
              }
              pass(); // show this batch now
            }),
          );
          try {
            sessionStorage.setItem(key, JSON.stringify(cache));
          } catch {
            /* storage full: the server keeps them anyway */
          }
          want = pass().filter((s) => !asked.has(s));
        }
      } finally {
        busy = false;
      }
    };

    void run();
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), 250);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
    return () => {
      stopped = true;
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [lang]);
  return null;
}
