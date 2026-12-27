import { describe, expect, it } from "vitest";
import { onlyLooked, replyFromTools } from "@/agent/after-failure";

const placed = { order_id: "ord_abc", restaurant: { name: "Tadka Cafe 73" }, items: [{ name: "Kadai Paneer", quantity: 1 }], total: 272, eta_minutes: 30 };

describe("the reply when the model fails after tools ran", () => {
  it("says the order went through, with its id, total and ETA, when place_order succeeded", () => {
    const t = replyFromTools([{ name: "preview_order", ok: true, result: { confirmation_id: "cnf_1", items: placed.items, total: 272 } }, { name: "place_order", ok: true, result: placed }]);
    expect(t).toMatch(/^Your order ord_abc is placed with Tadka Cafe 73: 1× Kadai Paneer, ₹272, arriving in about 30 minutes/);
  });
  it("says a preview is waiting and nothing is placed", () => {
    expect(replyFromTools([{ name: "preview_order", ok: true, result: { confirmation_id: "cnf_1", items: placed.items, total: 272 } }])).toMatch(/Nothing is placed yet/);
  });
  it("ignores failed calls: a refused place_order is not reported as placed", () => {
    const t = replyFromTools([{ name: "place_order", ok: false, result: { error: "SECOND_CONFIRMATION_REQUIRED" } }, { name: "add_to_cart", ok: true, result: { items: placed.items, total: 272 } }]);
    expect(t).toMatch(/^In your cart: 1× Kadai Paneer, ₹272\. Nothing is ordered yet/);
  });
  it("reports a tracked order's status", () => {
    const t = replyFromTools([{ name: "track_order", ok: true, result: { ...placed, status: "OUT_FOR_DELIVERY", minutes_remaining: 7 } }]);
    expect(t).toMatch(/^Order ord_abc from Tadka Cafe 73 \(1× Kadai Paneer, ₹272\) is out for delivery, about 7 min to go\./);
  });
  it("knows when nothing was changed", () => {
    expect(onlyLooked([])).toBe(true);
    expect(onlyLooked([{ name: "search_restaurants", ok: true }, { name: "place_order", ok: false }])).toBe(true);
    expect(onlyLooked([{ name: "add_to_cart", ok: true }])).toBe(false);
  });
  it("says nothing when no tool did anything worth reporting", () => {
    expect(replyFromTools([{ name: "search_restaurants", ok: true, result: { count: 3 } }])).toBe("");
  });
});
