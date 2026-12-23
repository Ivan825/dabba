/**
 * Follows an order's live status over Server-Sent Events until it is delivered or cancelled.
 * The server ends each stream after about five minutes (a function's time limit), and phones drop
 * connections; either way this connects again, after 1, 2, 4… up to 15 seconds, and at once when
 * the tab comes back into view or the network returns. Each new stream starts with the current
 * order, so nothing is missed. It stops for good on a final status or when the order can't be found.
 */
export type FollowStatus = "live" | "reconnecting" | "done";

type ES = { addEventListener(type: string, fn: (e: MessageEvent) => void): void; onerror: ((e: unknown) => void) | null; close(): void };
export type FollowDeps = {
  open: (url: string) => ES;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (t: unknown) => void;
  onWake?: (fn: () => void) => () => void;
};

const FINAL = new Set(["DELIVERED", "CANCELLED"]);
export const backoffMs = (attempt: number) => Math.min(15_000, 1000 * 2 ** attempt);

export function followOrder<T extends { status: string }>(orderId: string, onOrder: (o: T) => void, onStatus: (s: FollowStatus) => void, deps: FollowDeps): () => void {
  let es: ES | null = null;
  let timer: unknown = null;
  let attempt = 0;
  let stopped = false;

  const stop = (final: boolean) => {
    stopped = true;
    es?.close();
    es = null;
    if (timer) deps.clearTimer(timer);
    timer = null;
    if (final) onStatus("done");
    unwake();
  };
  const connect = () => {
    if (stopped) return;
    if (timer) deps.clearTimer(timer);
    timer = null;
    es?.close();
    const source = deps.open(`/api/orders/${orderId}/events`);
    es = source;
    source.addEventListener("order", (e) => {
      const o = JSON.parse(e.data) as T;
      attempt = 0;
      onStatus("live");
      onOrder(o);
      if (FINAL.has(o.status)) stop(true);
    });
    // The server's own "error" event: the order isn't there (or isn't this person's). Stop.
    source.addEventListener("error", (e) => {
      if (typeof (e as MessageEvent).data === "string") stop(true);
    });
    source.onerror = () => {
      if (stopped || es !== source) return;
      source.close();
      es = null;
      onStatus("reconnecting");
      timer = deps.setTimer(connect, backoffMs(attempt++));
    };
  };
  // Back in view or back online: don't wait out the backoff.
  const unwake = deps.onWake?.(() => {
    if (!stopped && !es) connect();
  }) ?? (() => {});
  connect();
  return () => stop(false);
}

/** The browser's EventSource, timers, and tab/network wake-ups. */
export const browserDeps = (): FollowDeps => ({
  open: (url) => new EventSource(url) as unknown as ES,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  onWake: (fn) => {
    const vis = () => document.visibilityState === "visible" && fn();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", fn);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("online", fn);
    };
  },
});
