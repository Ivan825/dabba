import { describe, expect, it } from "vitest";
import { statusClaimMismatch } from "@/agent/gates";

describe("after a cancel, money going back is not a delivery claim", () => {
  it.each([
    "I've cancelled it. The amount is on its way to your account.",
    "Cancelled. Since you paid by UPI, the money is on its way to your account.",
    "Done! Your order is cancelled and ₹450 is on its way back to your account.",
    "Cancelled. ₹450 is on its way back to your UPI.",
    "Order cancelled ✅ Your ₹320 is on its way back.",
    "Cancelled — the ₹450 you paid is on its way back to you.",
    "It's on its way back to your account within 5-7 days.",
  ])("%j", (r) => expect(statusClaimMismatch(r, "CANCELLED")).toBeUndefined());
});

describe("the order itself on its way is still a claim", () => {
  it.each([
    "Payment received and your order is on its way!",
    "Your payment went through and your food is on the way.",
    "Your order is out for delivery and the rider is on its way back to your area.",
    "Your order is on its way to you!",
  ])("%j", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBe("OUT_FOR_DELIVERY"));
});
