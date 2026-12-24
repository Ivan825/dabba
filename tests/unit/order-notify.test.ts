import { describe, expect, it } from "vitest";
import { notificationsWanted, statusMessage } from "@/lib/order-notify";

describe("order notifications", () => {
  it("have words for every status after placing, none for PLACED, and are off outside a browser", () => {
    for (const s of ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]) expect(statusMessage(s)).toBeTruthy();
    expect(statusMessage("PLACED")).toBeNull();
    expect(notificationsWanted()).toBe(false);
  });
});
