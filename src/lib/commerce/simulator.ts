/**
 * The order-status simulator. Status is a pure function of the time since the order was
 * placed, so no background worker is needed (and none can die): every read works out where
 * the order is now. Speed > 1 compresses the timeline for demos.
 *
 *   PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
 */
export const LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type LifecycleStatus = (typeof LIFECYCLE)[number];
export type OrderStatus = LifecycleStatus | "CANCELLED";

/** Statuses from which an order can still be cancelled (the kitchen has not started). */
export const CANCELLABLE: OrderStatus[] = ["PLACED", "ACCEPTED"];

export function simSpeed(): number {
  const n = Number(process.env.ORDER_SIM_SPEED ?? 1);
  return Number.isFinite(n) && n >= 1 && n <= 120 ? Math.floor(n) : 1;
}

/** Minutes after placing at which each status begins, in real (unscaled) time. */
export function plannedOffsets(prepMinutes: number, travelMinutes: number): Record<LifecycleStatus, number> {
  const accept = 1;
  const startCooking = 2;
  const ready = Math.max(startCooking + 1, prepMinutes + startCooking);
  return {
    PLACED: 0,
    ACCEPTED: accept,
    PREPARING: startCooking,
    OUT_FOR_DELIVERY: ready,
    DELIVERED: ready + travelMinutes,
  };
}

export type Timeline = { status: LifecycleStatus; at: Date; reached: boolean }[];

export function timeline(placedAt: Date, prepMinutes: number, travelMinutes: number, speed: number, now = new Date()): Timeline {
  const offsets = plannedOffsets(prepMinutes, travelMinutes);
  return LIFECYCLE.map((status) => {
    const at = new Date(placedAt.getTime() + (offsets[status] * 60_000) / speed);
    return { status, at, reached: at.getTime() <= now.getTime() };
  });
}

export function statusAt(placedAt: Date, prepMinutes: number, travelMinutes: number, speed: number, now = new Date()): LifecycleStatus {
  const t = timeline(placedAt, prepMinutes, travelMinutes, speed, now);
  return [...t].reverse().find((s) => s.reached)!.status;
}

/** Whole minutes until delivery from now, in the simulator's clock (0 once delivered). */
export function minutesRemaining(placedAt: Date, prepMinutes: number, travelMinutes: number, speed: number, now = new Date()) {
  const deliveredAt = timeline(placedAt, prepMinutes, travelMinutes, speed, now).at(-1)!.at;
  return Math.max(0, Math.ceil((deliveredAt.getTime() - now.getTime()) / 60_000));
}
