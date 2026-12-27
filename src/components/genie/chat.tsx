"use client";
import { QuickPerson } from "./quick-person";
import { BACK_ONLINE, OFFLINE_NOT_SENT, WENT_OFFLINE, connectionLostNotice, isNetworkFailure } from "@/lib/connection";
import { VoicePicker } from "./voice-picker";
import type { TraceStep } from "@/agent/genie";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { dishCardsFrom } from "@/lib/dish-cards";
import { DishCards } from "./dish-cards";
import { quickReplies } from "@/lib/quick-replies";
import { speechLang, utteranceFor } from "@/lib/speech";
import { useCallback, useEffect, useRef, useState } from "react";
import { GenieAvatar, GenieMascot, type Mood } from "@/components/genie-mascot";
import { ASK_EVENT, ASK_KEY } from "@/components/command-palette";
import { OrderTracker, type OrderView } from "@/components/order-tracker";
import { LimitChips, PreviewCard, ReplyActions, ReplyText, TiffinCart, ToolChip, type Cart, type Preview, type ToolTrace } from "./pieces";

/** What /api/genie/conversations/:id?view=chat returns (see src/agent/history.ts). */
type RestoredItem =
  | { kind: "user"; id: string; text: string }
  | { kind: "assistant"; id: string; text: string; tools: { id: string; name: string; input: unknown; ok: boolean; result: unknown }[] }
  | { kind: "preview"; id: string; preview: unknown; live: boolean; yesesNeeded: number }
  | { kind: "order"; id: string; order: OrderView };

type Item =
  | { kind: "user"; id: string; text: string }
  | { kind: "assistant"; id: string; text: string; tools: ToolTrace[]; streaming: boolean; notes?: string[] }
  | { kind: "preview"; id: string; preview: Preview; yesesNeeded: number }
  | { kind: "order"; id: string; order: OrderView }
  | { kind: "notice"; id: string; level: "info" | "warn"; text: string; addPerson?: string };

export type ChatProps = {
  name: string;
  diet: string;
  allergens: string[];
  budget: number;
  address: string;
  initialCart: Cart | null;
  usual: { name: string; restaurant: string }[];
  suggestions?: string[];
  activeOrder: OrderView | null;
  conversations: { id: string; title: string }[];
};

const uid = () => Math.random().toString(36).slice(2);

// Minimal typing for the browser speech APIs (not in the TS DOM lib everywhere).
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: (e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
};

export function GenieChat(props: ChatProps) {
  const t = useT();
  const [items, setItems] = useState<Item[]>(props.activeOrder ? [{ kind: "order", id: "active", order: props.activeOrder }] : []);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [cart, setCart] = useState<Cart | null>(props.initialCart);
  // Cart answers can arrive out of order (the stream, a dish card's Add, the panel's buttons): keep the newest.
  const showCart = useCallback((next: Cart | null) => setCart((prev) => (next && prev && (next.cart_version ?? 0) < (prev.cart_version ?? 0) ? prev : next)), []);
  const [limits, setLimits] = useState<{ avoidAllergens?: string[]; maxTotal?: number; diet?: string; maxEtaMinutes?: number; maxSpice?: number; minSpice?: number }>({});
  const [savedRules, setSavedRules] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  // Past chats, with delete: the first tap asks, the second deletes (messages and any 👍/👎 notes).
  const [chats, setChats] = useState(props.conversations);
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  async function removeChat(id: string) {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }
    setConfirmDelete(null);
    const res = await fetch(`/api/genie/conversations/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return;
    setChats((cs) => cs.filter((c) => c.id !== id));
    if (id === conversationId) router.replace("/app");
  }
  const [mood, setMood] = useState<Mood>("happy");
  const [livePreview, setLivePreview] = useState<string | null>(null);
  const lastAssistantId = [...items].reverse().find((x) => x.kind === "assistant")?.id;
  const [listening, setListening] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [stats, setStats] = useState<{ ms: number; tools: number; cost: number; trace?: TraceStep[] } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const aborter = useRef<AbortController | null>(null);
  const listenLang = useRef<string>("en-IN");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<Recognition | null>(null);
  // Hands-free: after Genie finishes (and finishes reading aloud), listen again. A spoken yes still never places an order.
  const [handsFree, setHandsFree] = useState(false);
  const handsFreeRef = useRef(false);
  const listenAgain = useRef<() => void>(() => {});

  // Follow new content, but only while the person is already at the bottom: a smooth scroll per streamed
  // token kept interrupting itself and could leave the view at the top, and scrolling up to re-read
  // shouldn't be yanked away.
  const pinned = useRef(true);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !pinned.current) return;
    const frame = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [items]);

  const patchAssistant = useCallback((id: string, fn: (a: Extract<Item, { kind: "assistant" }>) => Extract<Item, { kind: "assistant" }>) => {
    setItems((xs) => xs.map((x) => (x.kind === "assistant" && x.id === id ? fn(x) : x)));
  }, []);

  const send = useCallback(
    async (text: string, opts: { voice?: boolean; confirms?: string } = {}) => {
      const msg = text.trim();
      // A ref, not state: two clicks in the same moment both see busy === false.
      if (!msg || busy || inFlight.current) return;
      // Offline: send nothing and keep the words, instead of a "Failed to fetch" and a lost message.
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setInput(msg);
        setItems((xs) => [...xs, { kind: "notice", id: uid(), level: "warn", text: OFFLINE_NOT_SENT }]);
        return;
      }
      inFlight.current = true;
      pinned.current = true;
      if (!opts.voice) listenLang.current = speechLang(msg);
      setInput("");
      setBusy(true);
      setMood("thinking");
      setStats(null);
      const aId = uid();
      setItems((xs) => [...xs, { kind: "user", id: uid(), text: msg }, { kind: "assistant", id: aId, text: "", tools: [], streaming: true }]);
      let finalText = "";
      let partial = false;
      aborter.current = new AbortController();
      try {
        const res = await fetch("/api/genie", {
          signal: aborter.current.signal,
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: msg, conversation_id: conversationId, ...(opts.voice ? { voice: true } : {}), ...(opts.confirms ? { confirms: opts.confirms } : {}) }),
        });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.message ?? "Genie is unavailable right now.");
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          partial = true;
          buf += dec.decode(value, { stream: true });
          const frames = buf.split("\n\n");
          buf = frames.pop() ?? "";
          for (const f of frames) {
            const line = f.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;
            const e = JSON.parse(line.slice(6));
            switch (e.type) {
              case "conversation":
                setConversationId(e.id);
                // Keep the conversation in the URL, so a reload brings it back.
                if (!new URLSearchParams(window.location.search).get("c")) window.history.replaceState(null, "", `/app?c=${encodeURIComponent(e.id)}`);
                break;
              case "text":
                finalText += e.delta;
                patchAssistant(aId, (a) => ({ ...a, text: a.text + e.delta }));
                break;
              case "narration":
                // Working notes before tool calls move out of the reply and into the trace.
                finalText = "";
                patchAssistant(aId, (a) => ({ ...a, text: "", notes: [...(a.notes ?? []), e.text] }));
                break;
              case "tool_start":
                setMood("thinking");
                patchAssistant(aId, (a) => ({ ...a, tools: [...a.tools, { id: e.id, name: e.name, input: e.input }] }));
                break;
              case "tool_result":
                if (!e.ok) setMood("stop");
                patchAssistant(aId, (a) => ({ ...a, tools: a.tools.map((t) => (t.id === e.id ? { ...t, ok: e.ok, result: e.result, ms: e.ms, guarded: e.guarded } : t)) }));
                break;
              case "cart":
                showCart(e.cart);
                break;
              case "limits":
                setLimits(e.limits);
                break;
              case "preview": {
                const id = uid();
                setLivePreview(id);
                setItems((xs) => [...xs, { kind: "preview", id, preview: e.preview, yesesNeeded: e.yesesNeeded }]);
                break;
              }
              case "order":
                setMood("party");
                setLivePreview(null);
                setCart(null);
                setItems((xs) => [
                  ...xs,
                  {
                    kind: "order",
                    id: uid(),
                    order: {
                      ...e.order,
                      minutes_remaining: e.order.eta_minutes,
                      can_cancel: true,
                      timeline: [{ status: "PLACED", at: e.order.placed_at, done: true }],
                    },
                  },
                ]);
                break;
              case "notice":
                setItems((xs) => [...xs, { kind: "notice", id: uid(), level: e.level, text: e.message, ...(e.add_person ? { addPerson: e.add_person } : {}) }]);
                break;
              case "error":
                setItems((xs) => [...xs, { kind: "notice", id: uid(), level: "warn", text: e.message }]);
                break;
              case "done":
                setStats({ ms: e.ms, tools: e.toolCalls, cost: e.costUsd, trace: e.trace });
                break;
            }
          }
        }
      } catch (err) {
        const stopped = (err as Error).name === "AbortError";
        if (!stopped && isNetworkFailure(err)) {
          setInput((cur) => cur || msg);
          setItems((xs) => [...xs, { kind: "notice", id: uid(), level: "warn", text: connectionLostNotice(partial) }]);
          return;
        }
        setItems((xs) => [
          ...xs,
          stopped
            ? { kind: "notice", id: uid(), level: "info", text: "Stopped. Nothing more ran after you pressed Stop; anything shown above already happened." }
            : { kind: "notice", id: uid(), level: "warn", text: (err as Error).message },
        ]);
      } finally {
        inFlight.current = false;
        patchAssistant(aId, (a) => ({ ...a, streaming: false }));
        setBusy(false);
        setMood((m) => (m === "thinking" ? "happy" : m));
        if (speak && finalText && "speechSynthesis" in window) {
          const u = utteranceFor(finalText, props.address); // Hindi, Bengali or Tamil replies get a voice in that language
          u.onend = () => {
            if (handsFreeRef.current) listenAgain.current();
          };
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
        } else if (handsFreeRef.current) listenAgain.current();
      }
    },
    [busy, conversationId, patchAssistant, showCart, speak, props.address],
  );

  // Losing or regaining the network says so in the chat, once each time.
  useEffect(() => {
    const note = (text: string, level: "info" | "warn") => setItems((xs) => [...xs, { kind: "notice", id: uid(), level, text }]);
    const off = () => note(WENT_OFFLINE, "warn");
    const on = () => note(BACK_ONLINE, "info");
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, []);

  // Reload or a recent chat: rebuild the conversation from the server (?c=…).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("c");
    if (!id) return;
    let cancelled = false;
    void (async () => {
      const r = await fetch(`/api/genie/conversations/${encodeURIComponent(id)}?view=chat`);
      if (!r.ok || cancelled) return;
      const v = (await r.json()) as { conversationId: string; items: RestoredItem[] };
      setConversationId(v.conversationId);
      setItems(
        v.items.map((x): Item => {
          if (x.kind === "assistant") return { ...x, streaming: false, tools: x.tools.map((t) => ({ ...t })) };
          if (x.kind === "preview") return { kind: "preview", id: x.id, preview: x.preview as Preview, yesesNeeded: x.yesesNeeded };
          return x as Item;
        }),
      );
      const live = v.items.find((x) => x.kind === "preview" && x.live);
      setLivePreview(live?.id ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // A craving typed into the ⌘K palette: from another page via sessionStorage, or live via an event.
  useEffect(() => {
    const pending = sessionStorage.getItem(ASK_KEY);
    if (pending) {
      sessionStorage.removeItem(ASK_KEY);
      void send(pending);
    }
    const onAsk = (e: Event) => void send(String((e as CustomEvent<string>).detail ?? ""));
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, [send]);

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    startListening();
  }

  function toggleHandsFree() {
    const on = !handsFreeRef.current;
    handsFreeRef.current = on;
    setHandsFree(on);
    if (on && !listening && !busy) startListening();
    if (!on) recRef.current?.stop();
  }

  function startListening() {
    const W = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) {
      setItems((xs) => [...xs, { kind: "notice", id: uid(), level: "info", text: "Voice input needs Chrome or Edge." }]);
      return;
    }
    // Barge-in: talking over Genie stops it reading aloud.
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    const rec = new Ctor();
    rec.lang = listenLang.current; // the language of the person's last message
    rec.interimResults = true; // the words appear in the box while they're spoken
    rec.onresult = (e) => {
      const parts = Array.from(e.results);
      const said = parts.map((r) => r[0].transcript).join("").trim();
      setInput(said);
      if (parts.length && parts[parts.length - 1].isFinal) {
        rec.stop();
        // "Stop listening", "bas karo": hands-free ends; nothing is sent.
        if (/^(?:stop(?:\s+listening)?|bas(?:\s+karo)?|band\s+karo|that'?s\s+all)\.?$/i.test(said)) {
          handsFreeRef.current = false;
          setHandsFree(false);
          setInput("");
          return;
        }
        void send(said, { voice: true }); // marked as speech: a spoken yes never places an order
      }
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    setSpeak(true);
    rec.start();
  }

  listenAgain.current = () => {
    if (!recRef.current || !listening) startListening();
  };

  const empty = items.length === 0;
  // Chosen on the server: only prompts that find something for this person in their city.
  const suggestions = props.suggestions?.length ? props.suggestions : ["Something spicy under ₹300", "Best dessert near me"];

  return (
    <main className="mx-auto grid h-[calc(100dvh-64px)] w-full max-w-7xl gap-4 px-3 py-3 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* chat column */}
      <section className="sticker flex min-h-0 flex-col overflow-hidden bg-white">
        <header className="flex items-center gap-3 border-b-[2.5px] border-ink bg-paper-2 px-4 py-2">
          <GenieAvatar size={40} mood={mood === "stop" ? "stop" : "happy"} />
          <div className="min-w-0">
            <p className="display text-xl font-extrabold leading-tight">Genie</p>
            <p className="truncate text-xs text-ink-2">{busy ? "packing your dabba…" : `Delivering to ${props.address}`}</p>
          </div>
          <div className="ml-auto hidden items-center gap-2 sm:flex">
            {!savedRules && ((limits.avoidAllergens ?? []).some((a) => !props.allergens.includes(a)) || (limits.diet && limits.diet !== props.diet)) && (
              <button
                className="chip bg-white hover:bg-lime"
                title="Make the rules you mentioned in this chat permanent"
                onClick={async () => {
                  const body = {
                    allergens: [...new Set([...props.allergens, ...(limits.avoidAllergens ?? [])])],
                    allergens_base: props.allergens,
                    ...(limits.diet ? { diet: limits.diet } : {}),
                  };
                  const r = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
                  if (r.ok) setSavedRules(true);
                }}
              >
                💾 Save to my profile
              </button>
            )}
            <LimitChips
              diet={limits.diet ?? props.diet}
              allergens={[...new Set([...props.allergens, ...(limits.avoidAllergens ?? [])])]}
              maxTotal={limits.maxTotal}
              budget={props.budget}
              maxEtaMinutes={limits.maxEtaMinutes}
              maxSpice={limits.maxSpice}
              minSpice={limits.minSpice}
            />
          </div>
        </header>

        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-5"
        >
          {empty && (
            <div className="flex flex-col items-center py-6 text-center">
              <GenieMascot size={170} mood="happy" />
              <h2 className="display mt-3 text-3xl font-extrabold">{t("greet", { name: props.name.split(" ")[0] })}</h2>
              <p className="mt-1 max-w-md text-sm text-ink-2">{t("intro")}</p>
              <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
                {suggestions.map((s) => (
                  <button key={s} className="chip bg-white px-3 py-1.5 text-sm hover:bg-lime" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {items.map((it) => {
            switch (it.kind) {
              case "user": {
                // The person's latest message can be edited: its text goes back into the box to fix and send again.
                const latest = !items.slice(items.indexOf(it) + 1).some((x) => x.kind === "user");
                return (
                  <div key={it.id} className="flex flex-col items-end gap-0.5">
                    <p translate="no" className="max-w-[80%] rounded-2xl rounded-br-md border-[2.5px] border-ink bg-lime px-4 py-2 font-medium shadow-[2px_2px_0_0_#16120f]">{it.text}</p>
                    {latest && !busy && (
                      <button
                        type="button"
                        className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-muted hover:bg-ink/5"
                        onClick={() => {
                          setInput(it.text);
                          inputRef.current?.focus();
                        }}
                        aria-label="Edit this message and send it again"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                );
              }
              case "assistant":
                return (
                  <div key={it.id} className="flex gap-2.5">
                    <GenieAvatar size={32} />
                    <div className="min-w-0 max-w-[85%] space-y-2">
                      {it.tools.length > 0 && (
                        <div className="flex flex-col items-start gap-1">
                          {it.notes?.map((n, i) => (
                            <p key={`n${i}`} className="max-w-full text-[11px] italic text-muted">💭 {n}</p>
                          ))}
                          {it.tools.map((t) => (
                            <ToolChip key={t.id} t={t} />
                          ))}
                        </div>
                      )}
                      {(it.text || it.streaming) && (
                        <div translate="no" className="whitespace-pre-wrap rounded-2xl rounded-tl-md border-[2.5px] border-ink bg-paper px-4 py-2 shadow-[2px_2px_0_0_#16120f]">
                          <ReplyText text={it.text} />
                          {it.streaming && <span className="ml-0.5 animate-blink">▍</span>}
                        </div>
                      )}
                      {!it.streaming && !livePreview && dishCardsFrom(it.tools, 3, it.text).length > 0 && (
                        <DishCards cards={dishCardsFrom(it.tools, 3, it.text)} onCart={(c) => showCart(c as Cart)} />
                      )}
                      {it.text && !it.streaming && (
                        <ReplyActions
                          text={it.text}
                          address={props.address}
                          onRate={async (helpful, note) => {
                            const at = items.findIndex((x) => x.id === it.id);
                            const asked = [...items.slice(0, at)].reverse().find((x) => x.kind === "user");
                            const r = await fetch("/api/genie/feedback", {
                              method: "POST",
                              headers: { "content-type": "application/json" },
                              body: JSON.stringify({
                                helpful,
                                note,
                                asked: asked && asked.kind === "user" ? asked.text : "(no message)",
                                reply: it.text,
                                tools: it.tools.map((t) => (t.guarded ? `${t.name} (${t.guarded})` : t.ok === false ? `${t.name} (refused)` : t.name)),
                                conversation_id: conversationId,
                              }),
                            }).catch(() => null);
                            return !!r?.ok;
                          }}
                        />
                      )}
                      {/* Tap-to-answer, only on the latest reply, and never beside a live order preview (its own Yes is tied to it). */}
                      {it.id === lastAssistantId && !it.streaming && !busy && !livePreview && quickReplies(it.text).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 pl-1" aria-label="Quick answers">
                          {quickReplies(it.text).map((q) => (
                            <button key={q} type="button" onClick={() => send(q)} className="chip bg-white px-3 py-1 text-xs hover:bg-lime">
                              {q}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              case "preview":
                return (
                  <div key={it.id} className="pl-10">
                    <PreviewCard
                      p={it.preview}
                      yesesNeeded={it.yesesNeeded}
                      live={livePreview === it.id && !busy}
                      onYes={() => send("Yes, place it", { confirms: it.preview.confirmation_id })}
                      onChange={() => inputRef.current?.focus()}
                      onAgain={() => send("Please preview my order again")}
                    />
                  </div>
                );
              case "order":
                return (
                  <div key={it.id} className="pl-10">
                    <OrderTracker initial={it.order} />
                  </div>
                );
              case "notice":
                return (
                  <div key={it.id} className="mx-auto max-w-md">
                    <p className={`rounded-xl border-2 border-ink px-3 py-1.5 text-center text-sm font-semibold ${it.level === "warn" ? "bg-haldi" : "bg-sky/40"}`}>{it.text}</p>
                    {it.addPerson && <QuickPerson relation={it.addPerson} />}
                  </div>
                );
            }
          })}
        </div>

        <form
          className="flex items-end gap-2 border-t-[2.5px] border-ink bg-paper-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <button type="button" onClick={toggleMic} className={`btn btn-sm ${listening ? "btn-hot animate-pulse" : "btn-ghost"}`} aria-label={t("speak")} title="Speak (en-IN)">
            {listening ? "● listening" : "🎙"}
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={handsFree}
            onClick={toggleHandsFree}
            className={`btn btn-sm hidden sm:inline-flex ${handsFree ? "bg-lime" : "btn-ghost"}`}
            title="Hands-free: Genie listens again after each reply. Say “stop listening” to end. A spoken yes never places an order; confirm by tapping."
          >
            {handsFree ? "Hands-free on" : "Hands-free"}
          </button>
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => {
              // Starting to type stops Genie reading aloud.
              if (!input && "speechSynthesis" in window && window.speechSynthesis.speaking) window.speechSynthesis.cancel();
              setInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            placeholder={busy ? "Genie is on it…" : t("placeholder")}
            className="input max-h-32 min-h-[44px] flex-1 resize-none"
            aria-label="Message Genie"
          />
          {busy ? (
            <button type="button" className="btn btn-ghost" onClick={() => aborter.current?.abort()} aria-label="Stop Genie's reply">
              ■ Stop
            </button>
          ) : (
            <button className="btn btn-primary" disabled={!input.trim()}>
              {t("send")}
            </button>
          )}
        </form>
        <div className="flex items-center justify-between gap-2 bg-paper-2 px-4 pb-2 text-[11px] text-muted">
          <label className="flex cursor-pointer items-center gap-1">
            <input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} /> {t("readAloud")}
          </label>
          {speak && <VoicePicker />}
          {stats && (
            <details className="font-mono">
              <summary className="cursor-pointer">
                {(stats.ms / 1000).toFixed(1)}s · {stats.tools} tool calls · ${stats.cost.toFixed(4)}
              </summary>
              {stats.trace?.length ? (
                <ol aria-label="How this reply was made" className="mt-1 max-h-40 space-y-0.5 overflow-auto text-left" tabIndex={0}>
                  {stats.trace.map((s, i) => (
                    <li key={i}>
                      {s.kind === "model" && `🧠 model (${s.provider === "claude" ? "Claude" : s.provider === "own" ? "your own key" : "shared model"}) ${s.ms} ms · ${s.tokens_in}→${s.tokens_out} tokens`}
                      {s.kind === "tool" && `${s.ok ? "🔧" : "🛡"} ${s.name} ${s.ms} ms${s.guarded ? ` · ${s.guarded}` : ""}`}
                      {s.kind === "guard" && `🛡 guard: ${s.code}`}
                      {s.kind === "follow_up" && `↩ follow-up: ${s.text.slice(0, 80)}…`}
                      {s.kind === "held" && `✋ held back a claim: ${s.claim}`}
                    </li>
                  ))}
                </ol>
              ) : null}
            </details>
          )}
        </div>
      </section>

      {/* side column */}
      <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto lg:flex">
        <div className="sticker bg-white p-4">
          <TiffinCart
            cart={cart}
            onAdjust={async (dishId, goal) => {
              const r = await fetch("/api/cart/adjust", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dish_id: dishId, goal }) });
              const j = await r.json();
              if (r.ok) {
                showCart(j);
                setItems((xs) => [...xs, { kind: "notice", id: uid(), level: "info", text: goal === "safe" ? `Swapped ${j.adjusted.from} → ${j.adjusted.to} so it fits your rules. Ask Genie to preview again.` : `Swapped ${j.adjusted.from} → ${j.adjusted.to} (${goal}). Ask Genie to preview again.` }]);
              } else setItems((xs) => [...xs, { kind: "notice", id: uid(), level: "warn", text: j.message }]);
            }}
            onClear={async () => {
              const r = await fetch("/api/cart", { method: "DELETE" });
              showCart(await r.json());
            }}
          />
        </div>
        <div className="sticker bg-paper-2 p-4 text-sm">
          <p className="display text-lg font-extrabold">{t("houseRules")} 🛡</p>
          <ul className="mt-2 space-y-1.5 text-ink-2">
            <li>• {t("rule1")}</li>
            <li>• {t("rule2")}</li>
            <li>• {t("rule3")}</li>
            <li>• {t("rule4")}</li>
          </ul>
        </div>
        {chats.length > 0 && (
          <div className="sticker bg-white p-4 text-sm">
            <div className="flex items-baseline justify-between">
              <p className="display text-lg font-extrabold">{t("recent")}</p>
              <a href="/app" className="text-xs font-bold underline">
                {t("newChat")}
              </a>
            </div>
            <ul className="mt-2 space-y-1">
              {chats.slice(0, 6).map((c) => (
                <li key={c.id} className="flex items-center gap-1">
                  <a href={`/app?c=${encodeURIComponent(c.id)}`} className={`min-w-0 flex-1 truncate text-ink-2 hover:underline ${c.id === conversationId ? "font-bold text-ink" : ""}`}>
                    💬 {c.title}
                  </a>
                  <button
                    type="button"
                    onClick={() => removeChat(c.id)}
                    aria-label={confirmDelete === c.id ? `Confirm: delete chat ${c.title}` : `Delete chat ${c.title}`}
                    className={`shrink-0 rounded px-1 text-xs font-bold ${confirmDelete === c.id ? "bg-chilli text-white" : "text-ink-2 hover:text-chilli"}`}
                  >
                    {confirmDelete === c.id ? "Delete?" : "×"}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </main>
  );
}
