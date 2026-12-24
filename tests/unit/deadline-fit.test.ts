import { describe, expect, it } from "vitest";
import { comparedToLast } from "@/lib/commerce/orders";
import { deadlineFit } from "@/lib/commerce/catalogue";

describe("deadline fit", () => {
  it("says how much slack a dish leaves, and calls it tight when a late kitchen would miss it", () => {
    expect(deadlineFit(28, 30)).toEqual({ slack_minutes: 2, deadline_fit: "tight" });
    expect(deadlineFit(50, 60)).toEqual({ slack_minutes: 10, deadline_fit: "comfortable" });
    expect(deadlineFit(52, 60)).toEqual({ slack_minutes: 8, deadline_fit: "tight" }); // under a sixth of 60
    expect(deadlineFit(20, undefined)).toEqual({});
    expect(deadlineFit(40, 30)).toEqual({});
  });
});

describe("compared with your last order here", () => {
  it("says more, less or the same, with when and what", () => {
    const last = { order_id: "ord_1", total: 312, days_ago: 3, items: "1× Masala Dosa" };
    expect(comparedToLast(272, last)).toMatchObject({ difference: -40, line: "₹40 less than your last order here (₹312, 3 days ago: 1× Masala Dosa)" });
    expect(comparedToLast(350, { ...last, days_ago: 1 }).line).toMatch(/^₹38 more than .*yesterday/);
    expect(comparedToLast(312, { ...last, days_ago: 0 }).line).toMatch(/^the same as .*today/);
  });
});
