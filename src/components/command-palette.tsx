"use client";
import { useT } from "./i18n";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * ⌘K / Ctrl+K palette. Besides jumping between pages it takes a craving: "Ask Genie" hands the
 * text to the chat, "Search dishes" opens Browse with it.
 *
 * The craving travels through sessionStorage (or an in-page event when the chat is already open),
 * never through the URL, so a link someone sends you can't make your browser talk to Genie.
 */
export const ASK_KEY = "dabba:ask";
export const ASK_EVENT = "dabba:ask";

type Action = { id: string; label: string; hint?: string; run: () => void };

export function CommandPalette({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setSel(0);
  }, []);
  const go = useCallback(
    (href: string) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") close();
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("dabba:palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("dabba:palette", onOpen);
    };
  }, [close]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const actions = useMemo<Action[]>(() => {
    const text = q.trim();
    const typed: Action[] = [];
    if (text) {
      if (signedIn) {
        typed.push({
          id: "ask",
          label: `Ask Genie: “${text}”`,
          hint: "↵",
          run: () => {
            close();
            if (pathname === "/app") window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: text }));
            else {
              sessionStorage.setItem(ASK_KEY, text);
              router.push("/app");
            }
          },
        });
      }
      typed.push({ id: "search", label: `Search dishes: “${text}”`, run: () => go(signedIn ? `/browse?q=${encodeURIComponent(text)}` : "/login?next=/browse") });
    }
    const pages: Action[] = (
      signedIn
        ? [
            ["/app", "Chat with Genie"],
            ["/browse", "Browse restaurants"],
            ["/orders", "Your orders"],
            ["/profile", "Profile, household and spice level"],
            ["/connect", "Connect an AI assistant (MCP)"],
          ]
        : [
            ["/login", "Sign in, or try without an account"],
            ["/connect", "Connect an AI assistant (MCP)"],
          ]
    )
      .concat([
        ["/safety", "Safety rules and red team"],
        ["/evals", "Eval results"],
        ["/verify", "Verify a signed receipt"],
        ["/#tour", "Watch the 2-minute tour"],
      ])
      .map(([href, label]) => ({ id: href, label, run: () => go(href) }));
    const lower = text.toLowerCase();
    return [...typed, ...pages.filter((p) => !lower || p.label.toLowerCase().includes(lower))];
  }, [q, signedIn, pathname, close, go, router]);

  if (!open) return null;
  const active = Math.min(sel, Math.max(actions.length - 1, 0));
  // Portalled to <body>: the nav's backdrop blur would otherwise trap a fixed overlay inside it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/40 px-4 pt-[14vh]" onMouseDown={close}>
      <div role="dialog" aria-modal="true" aria-label="Command palette" className="sticker w-full max-w-xl overflow-hidden bg-paper" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, actions.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              actions[active]?.run();
            }
          }}
          placeholder={signedIn ? "Craving something? Or jump to a page…" : "Search, or jump to a page…"}
          aria-label="Command"
          aria-controls="palette-list"
          aria-activedescendant={actions[active] ? `palette-${active}` : undefined}
          className="w-full border-b-[2.5px] border-ink bg-white px-5 py-4 text-lg font-semibold outline-none"
        />
        <ul id="palette-list" role="listbox" className="max-h-80 overflow-y-auto p-2">
          {actions.map((a, i) => (
            <li
              key={a.id}
              id={`palette-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setSel(i)}
              onClick={a.run}
              className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold ${i === active ? "bg-lime" : ""}`}
            >
              <span className="truncate">{a.label}</span>
              {a.hint && i === active && <kbd className="ml-3 shrink-0 font-mono text-xs opacity-60">{a.hint}</kbd>}
            </li>
          ))}
          {actions.length === 0 && <li className="px-3 py-2.5 text-sm text-muted">Nothing matches.</li>}
        </ul>
        <p className="border-t-2 border-ink/10 px-4 py-2 text-[11px] text-muted">↑↓ to move · ↵ to choose · esc to close · Genie still asks before ordering anything</p>
      </div>
    </div>,
    document.body,
  );
}

/** The small ⌘K button in the nav; opens the palette. */
export function PaletteButton() {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("dabba:palette"))}
      className="hidden items-center gap-1.5 rounded-full border-2 border-ink bg-white px-2.5 py-1 text-xs font-bold lg:inline-flex"
      aria-keyshortcuts="Control+K Meta+K"
    >
      <span>{t("search")}</span>
      <kbd aria-hidden="true" className="rounded border border-ink/30 px-1 font-mono text-[10px]">⌘K</kbd>
    </button>
  );
}
