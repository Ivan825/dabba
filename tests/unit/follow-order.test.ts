import { describe, expect, it } from "vitest";
import { backoffMs, followOrder, type FollowDeps, type FollowStatus } from "@/lib/follow-order";

class FakeES {
  listeners: Record<string, ((e: MessageEvent) => void)[]> = {};
  onerror: ((e: unknown) => void) | null = null;
  closed = false;
  constructor(public url: string) {}
  addEventListener(t: string, fn: (e: MessageEvent) => void) {
    (this.listeners[t] ??= []).push(fn);
  }
  emit(t: string, data?: unknown) {
    for (const fn of this.listeners[t] ?? []) fn({ data: data === undefined ? undefined : JSON.stringify(data) } as MessageEvent);
  }
  close() {
    this.closed = true;
  }
}

function harness() {
  const sources: FakeES[] = [];
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = [];
  let wake: () => void = () => {};
  const deps: FollowDeps = {
    open: (url) => {
      const s = new FakeES(url);
      sources.push(s);
      return s;
    },
    setTimer: (fn, ms) => {
      const t = { fn, ms, cleared: false };
      timers.push(t);
      return t;
    },
    clearTimer: (t) => ((t as { cleared: boolean }).cleared = true),
    onWake: (fn) => {
      wake = fn;
      return () => (wake = () => {});
    },
  };
  const orders: { status: string }[] = [];
  const statuses: FollowStatus[] = [];
  const stop = followOrder<{ status: string }>("ord_1", (o) => orders.push(o), (s) => statuses.push(s), deps);
  const fire = () => timers.filter((t) => !t.cleared).pop()!.fn();
  return { sources, timers, orders, statuses, stop, fire, wake: () => wake() };
}

describe("live order tracking keeps following until the order is done", () => {
  it("reconnects when the server ends the stream (the old tracker stopped here, ~5 minutes in)", () => {
    const h = harness();
    expect(h.sources[0].url).toBe("/api/orders/ord_1/events");
    h.sources[0].emit("order", { status: "PREPARING" });
    h.sources[0].onerror!({}); // the 290-second limit, or a dropped connection
    expect(h.sources[0].closed).toBe(true);
    expect(h.statuses.at(-1)).toBe("reconnecting");
    expect(h.timers.at(-1)!.ms).toBe(1000);
    h.fire();
    expect(h.sources).toHaveLength(2);
    h.sources[1].emit("order", { status: "OUT_FOR_DELIVERY" });
    expect(h.orders.map((o) => o.status)).toEqual(["PREPARING", "OUT_FOR_DELIVERY"]);
    expect(h.statuses.at(-1)).toBe("live");
  });

  it("backs off 1, 2, 4… up to 15 seconds while the server is unreachable, and resets once it answers", () => {
    expect([0, 1, 2, 3, 4, 5].map(backoffMs)).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);
    const h = harness();
    for (let i = 0; i < 3; i++) {
      h.sources.at(-1)!.onerror!({});
      h.fire();
    }
    expect(h.timers.map((t) => t.ms)).toEqual([1000, 2000, 4000]);
    h.sources.at(-1)!.emit("order", { status: "PREPARING" });
    h.sources.at(-1)!.onerror!({});
    expect(h.timers.at(-1)!.ms).toBe(1000);
  });

  it("reconnects at once when the tab comes back or the network returns", () => {
    const h = harness();
    h.sources[0].onerror!({});
    h.wake();
    expect(h.sources).toHaveLength(2);
    expect(h.timers[0].cleared).toBe(true);
    h.wake(); // already connected: no second stream
    expect(h.sources).toHaveLength(2);
  });

  it("stops for good on delivered, cancelled, an unknown order, or when the page leaves", () => {
    for (const status of ["DELIVERED", "CANCELLED"]) {
      const h = harness();
      h.sources[0].emit("order", { status });
      expect(h.sources[0].closed).toBe(true);
      expect(h.statuses.at(-1)).toBe("done");
      h.wake();
      expect(h.sources).toHaveLength(1);
    }
    const missing = harness();
    missing.sources[0].emit("error", { message: "Order not found." });
    expect(missing.sources[0].closed).toBe(true);
    expect(missing.statuses.at(-1)).toBe("done");
    const left = harness();
    left.sources[0].onerror!({});
    left.stop();
    expect(left.timers[0].cleared).toBe(true);
    left.wake();
    expect(left.sources).toHaveLength(1);
  });
});
