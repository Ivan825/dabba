"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "./i18n";

type Plan = {
  id: string;
  name: string;
  restaurant: string;
  schedule: string;
  mode: "auto" | "ask";
  max_total: number;
  paused: boolean;
  total_now?: number;
};
type Run = {
  id: string;
  name: string;
  restaurant: string;
  deliver_at: string;
  status: "scheduled" | "placing" | "placed" | "needs_you" | "skipped" | "missed";
  mode: "auto" | "ask";
  order_id?: string;
  reason?: string;
  now_total?: number;
  blocked?: string;
};
type OrderOption = { id: string; label: string; total: number };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const IST_MS = 5.5 * 3600_000;
const istDate = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
const istTime = (iso: string) => new Date(new Date(iso).getTime() + IST_MS).toISOString().slice(11, 16);
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const STATUS: Record<Run["status"], { label: string; cls: string }> = {
  scheduled: { label: "booked", cls: "bg-sky/60" },
  placing: { label: "ordering…", cls: "bg-haldi" },
  placed: { label: "ordered", cls: "bg-lime" },
  needs_you: { label: "needs you", cls: "bg-haldi" },
  skipped: { label: "skipped", cls: "bg-steel" },
  missed: { label: "missed", cls: "bg-steel" },
};

export function MealPlanner({ plans, runs, orders, hasCart, from, nowMs }: { plans: Plan[]; runs: Run[]; orders: OrderOption[]; hasCart: boolean; from?: string; nowMs: number }) {
  const router = useRouter();
  const t = useT();
  const today = istDate(new Date(nowMs));
  const week = Array.from({ length: 7 }, (_, i) => istDate(new Date(nowMs + i * 86400_000)));

  const [source, setSource] = useState(from && orders.some((o) => o.id === from) ? from : hasCart ? "cart" : (orders[0]?.id ?? ""));
  const [repeat, setRepeat] = useState(true);
  const [date, setDate] = useState(week[1]);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [time, setTime] = useState("13:00");
  const [mode, setMode] = useState<"auto" | "ask">("ask");
  const [cap, setCap] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ level: "info" | "warn"; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function call(key: string, url: string, init: RequestInit, ok: (j: Record<string, unknown>) => string) {
    setBusy(key);
    setMessage(null);
    const r = await fetch(url, { ...init, headers: { "content-type": "application/json" } }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(null);
    if (r?.ok) {
      setMessage({ level: "info", text: ok(j) });
      router.refresh();
    } else setMessage({ level: "warn", text: (j.message as string) ?? "That didn't work. Try again." });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!source) return setMessage({ level: "warn", text: "Order something first, or add dishes to your cart, then plan it here." });
    const payload = {
      source: source === "cart" ? { cart: true } : { order_id: source },
      time,
      mode,
      ...(repeat ? { days } : { on_date: date }),
      ...(cap ? { max_total: Number(cap) } : {}),
    };
    void call("create", "/api/meals", { method: "POST", body: JSON.stringify(payload) }, (j) => {
      const plan = j.plan as Plan;
      return `Planned: ${plan.name}, ${plan.schedule.toLowerCase()}.${j.warning ? ` ${j.warning}` : ""}`;
    });
  }

  const needsYou = runs.filter((r) => r.status === "needs_you");

  return (
    <div className="mt-6 space-y-8">
      {message && (
        <p role="status" className={`sticker px-4 py-3 text-sm font-semibold ${message.level === "warn" ? "bg-haldi/50" : "bg-lime/50"}`}>
          {message.text}
        </p>
      )}

      {needsYou.length > 0 && (
        <section className="sticker bg-haldi/40 p-5">
          <h2 className="display text-2xl font-extrabold">Waiting for you</h2>
          <ul className="mt-3 space-y-2">
            {needsYou.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ink bg-white px-4 py-3">
                <span>
                  <b>{r.name}</b> · {r.restaurant} · for {istTime(r.deliver_at)} {istDate(new Date(r.deliver_at)) === today ? "today" : DAYS[new Date(new Date(r.deliver_at).getTime() + IST_MS).getUTCDay()]}
                  <span className="block text-xs text-ink-2">{r.blocked ?? r.reason}</span>
                </span>
                <span className="flex gap-2">
                  {!r.blocked && (
                    <button className="btn btn-primary btn-sm" disabled={busy === r.id} onClick={() => call(r.id, `/api/meals/runs/${r.id}`, { method: "POST", body: JSON.stringify({ action: "order_now" }) }, () => `Ordered ${r.name}.`)}>
                      {busy === r.id ? "Ordering…" : `Order now${r.now_total ? ` · ${inr(r.now_total)}` : ""}`}
                    </button>
                  )}
                  <button className="btn btn-ghost btn-sm" onClick={() => call(`skip-${r.id}`, `/api/meals/runs/${r.id}`, { method: "POST", body: JSON.stringify({ action: "skip" }) }, () => `Skipped ${r.name}.`)}>
                    Skip
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="This week">
        <h2 className="display text-2xl font-extrabold">{t("thisWeek")}</h2>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-7">
          {week.map((d) => {
            const day = new Date(`${d}T00:00:00Z`);
            const items = runs.filter((r) => istDate(new Date(r.deliver_at)) === d);
            return (
              <div key={d} className={`sticker min-h-28 bg-white p-2 ${d === today ? "ring-2 ring-chilli" : ""}`}>
                <p className="text-xs font-bold uppercase tracking-wide text-ink-2">
                  {d === today ? "Today" : DAYS[day.getUTCDay()]} {day.getUTCDate()}
                </p>
                <ul className="mt-1 space-y-1">
                  {items.map((r) => (
                    <li key={r.id} className="rounded-lg border border-ink/30 bg-steel/40 p-1.5 text-[11px] leading-tight">
                      <span className="font-mono font-bold">{istTime(r.deliver_at)}</span> {r.name}
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <span className={`chip px-1.5 py-0 text-[10px] ${STATUS[r.status].cls}`}>{r.status === "scheduled" && r.mode === "ask" ? "asks you" : STATUS[r.status].label}</span>
                        {r.order_id && (
                          <Link className="font-semibold underline" href={`/orders/${r.order_id}`}>
                            track
                          </Link>
                        )}
                        {r.status === "scheduled" && (
                          <button className="font-semibold underline" aria-label={`Skip ${r.name} on ${d}`} onClick={() => call(`skip-${r.id}`, `/api/meals/runs/${r.id}`, { method: "POST", body: JSON.stringify({ action: "skip" }) }, () => `Skipped ${r.name}.`)}>
                            skip
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                  {items.length === 0 && <li className="text-[11px] text-ink-2">Nothing planned</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <form onSubmit={submit} className="sticker space-y-4 bg-white p-5" aria-label="Plan a meal">
          <h2 className="display text-2xl font-extrabold">{t("planMeal")}</h2>
          <label className="block text-sm font-bold">
            What
            <select className="mt-1 w-full rounded-lg border-2 border-ink bg-white px-2 py-2 text-sm font-normal" value={source} onChange={(e) => setSource(e.target.value)}>
              {hasCart && <option value="cart">What&apos;s in my cart now</option>}
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  Repeat: {o.label} ({inr(o.total)})
                </option>
              ))}
              {!hasCart && orders.length === 0 && <option value="">Order something first</option>}
            </select>
          </label>

          <fieldset className="text-sm">
            <legend className="font-bold">When</legend>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-1">
                <input type="radio" name="when" checked={repeat} onChange={() => setRepeat(true)} /> Every week on
              </label>
              <label className="flex items-center gap-1">
                <input type="radio" name="when" checked={!repeat} onChange={() => setRepeat(false)} /> Once, on a date
              </label>
            </div>
            {repeat ? (
              <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Days of the week">
                {DAYS.map((name, i) => (
                  <button
                    type="button"
                    key={name}
                    aria-pressed={days.includes(i)}
                    className={`rounded-lg border-2 border-ink px-2 py-1 text-xs font-bold ${days.includes(i) ? "bg-lime" : "bg-white"}`}
                    onClick={() => setDays((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]))}
                  >
                    {name}
                  </button>
                ))}
              </div>
            ) : (
              <input type="date" aria-label="Date" className="mt-2 rounded-lg border-2 border-ink px-2 py-1" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
            )}
          </fieldset>

          <label className="block text-sm font-bold">
            Arrives at (IST)
            <input type="time" className="mt-1 block rounded-lg border-2 border-ink px-2 py-1 font-normal" value={time} onChange={(e) => setTime(e.target.value)} required />
          </label>

          <fieldset className="text-sm">
            <legend className="font-bold">When it&apos;s time</legend>
            <label className="mt-1 flex items-start gap-2">
              <input type="radio" name="mode" checked={mode === "ask"} onChange={() => setMode("ask")} className="mt-1" />
              <span>Ask me first: one tap to order, shown here with the price.</span>
            </label>
            <label className="mt-1 flex items-start gap-2">
              <input type="radio" name="mode" checked={mode === "auto"} onChange={() => setMode("auto")} className="mt-1" />
              <span>Order it automatically, if every check still passes and it costs no more than:</span>
            </label>
            {mode === "auto" && (
              <input
                type="number"
                inputMode="numeric"
                aria-label="Most it may cost, in rupees"
                className="ml-6 mt-1 w-32 rounded-lg border-2 border-ink px-2 py-1"
                placeholder="today's price + 10%"
                min={1}
                max={2000}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            )}
          </fieldset>

          <button className="btn btn-primary w-full" disabled={busy === "create"}>
            {busy === "create" ? "…" : t("planIt")}
          </button>
          <p className="text-xs text-ink-2">Meals over ₹2,000 can&apos;t be booked ahead: those are always confirmed twice, live.</p>
        </form>

        <div className="space-y-3">
          <h2 className="display text-2xl font-extrabold">{t("yourPlans")}</h2>
          {plans.length === 0 && <p className="text-sm text-ink-2">No plans yet. Your weekday lunch, a Sunday treat: plan it once and it&apos;s on the calendar.</p>}
          {plans.map((p) => (
            <div key={p.id} className={`sticker bg-white p-4 text-sm ${p.paused ? "opacity-70" : ""}`}>
              <p className="font-bold">{p.name}</p>
              <p className="text-ink-2">
                {p.restaurant} · {p.schedule}
              </p>
              <p className="mt-1 text-xs">
                {p.mode === "auto" ? `Orders automatically up to ${inr(p.max_total)}` : "Asks you first"}
                {p.total_now != null ? ` · ${inr(p.total_now)} today` : ""}
                {p.paused ? " · paused" : ""}
              </p>
              <div className="mt-2 flex gap-2">
                <button className="btn btn-ghost btn-sm" onClick={() => call(`pause-${p.id}`, `/api/meals/${p.id}`, { method: "PATCH", body: JSON.stringify({ paused: !p.paused }) }, () => (p.paused ? `Resumed ${p.name}.` : `Paused ${p.name}.`))}>
                  {p.paused ? "Resume" : "Pause"}
                </button>
                {confirmDelete === p.id ? (
                  <button className="btn btn-sm bg-chilli text-white" onClick={() => call(`del-${p.id}`, `/api/meals/${p.id}`, { method: "DELETE" }, () => `Deleted ${p.name}.`)}>
                    Yes, delete it
                  </button>
                ) : (
                  <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(p.id)}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
