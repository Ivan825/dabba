import { describe, expect, it } from "vitest";
import { isLateNightKitchen, servingNow } from "@/lib/commerce/catalogue";

// IST = UTC + 5:30. These are UTC instants chosen to land on the IST times named.
const ist = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 22, hh, mm) - 5.5 * 3600_000);

describe("kitchen hours (IST)", () => {
  it.each([
    ["10:00-23:00", ist(12), true],
    ["10:00-23:00", ist(23, 30), false],
    ["10:00-23:00", ist(9, 59), false],
    ["18:00-02:00", ist(23, 30), true],
    ["18:00-02:00", ist(1, 15), true],
    ["18:00-02:00", ist(3), false],
    ["18:00-02:00", ist(12), false],
  ])("%s at %s → %s", (hours, when, expected) => expect(servingNow(hours, when)).toBe(expected));

  it("spots kitchens that cook past midnight", () => {
    expect(isLateNightKitchen("18:00-02:00")).toBe(true);
    expect(isLateNightKitchen("10:00-23:00")).toBe(false);
  });
});
