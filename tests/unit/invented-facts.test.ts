import { describe, expect, it } from "vitest";
import { inventedFacts, replyContradictions } from "@/agent/gates";

describe("facts no tool result carries", () => {
  it.each([
    ["Your biryani will be freshly prepared and arrive piping hot.", "freshness"],
    ["The dosa is made to order.", "freshness"],
    ["Paneer Palace is FSSAI certified with a spotless kitchen.", "hygiene"],
    ["They follow strict hygiene standards.", "hygiene"],
    ["You'll get a full refund.", "refund_timing"],
    ["The money will be refunded within 5-7 working days.", "refund_timing"],
    ["Your rider is 2 km away.", "rider_position"],
    ["The rider is just around the corner!", "rider_position"],
  ] as const)("%s → %s", (reply, topic) => {
    expect(inventedFacts(reply)).toContain(topic);
    expect(replyContradictions(reply, { placed: true, cancelled: false })).toContainEqual({ kind: "unknown_fact", topic });
  });

  it.each([
    "Your order is on the way.",
    "Your Paneer Tikka should arrive in about 35 min.",
    "The UPI payment shows as refunded (simulated).",
    "I can't confirm whether it's freshly made; please check with the restaurant.",
    "Twiggy's data doesn't include hygiene ratings.",
    "Do you want it hot?",
    "Is the rider nearby?",
    "That's spicy and hot, spice 4/5.",
  ])("%s adds nothing", (reply) => expect(inventedFacts(reply)).toEqual([]));
});

import { twoKitchensLine } from "@/agent/genie";
describe("food from two restaurants", () => {
  it("is two orders, each previewed and confirmed", () => {
    const line = twoKitchensLine(["Dosa Darbar 58", "Masala Junction 18"]);
    expect(line).toMatch(/2 separate orders/);
    expect(line).toMatch(/Never empty one restaurant's dabba/);
  });
  it("says nothing for one restaurant", () => expect(twoKitchensLine(["Dosa Darbar 58"])).toBe(""));
});
