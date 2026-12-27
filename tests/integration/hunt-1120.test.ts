import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn, referencedOption, statusClaimMismatch } from "@/agent/gates";
import { normaliseAllergens } from "@/lib/safety";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromTurn(t, "").avoidAllergens ?? [])].sort();
const turn = (t: string) => [...(limitsFromTurn(t, "Any allergies?").avoidAllergens ?? [])].sort();

describe("an order after an ellipsis or a closing phrase is an order", () => {
  it.each(["allergic to peanuts... prawns please", "allergic to peanuts... eggs please"])("%s → peanut only", (t) => expect(so(t)).toEqual(["peanut"]));
  it.each(["no allergies at all... prawns please", "no restrictions... eggs please"])("%s → nothing", (t) => expect(so(t)).toEqual([]));
  it.each(["that's it, prawns please", "that's all, eggs please", "nothing else, eggs please", "that's it thanks, prawns"])("answer %j → nothing", (t) => expect(turn(t)).toEqual([]));
  it.each([["nothing else but eggs", ["egg"]], ["eggs please", ["egg"]], ["eggs that's it, 2 dosas", ["egg"]], ["allergic to peanuts... milk n eggs", ["dairy", "egg", "peanut"]]] as const)("%j → %j", (t, want) => expect(t.startsWith("allergic") ? so(t) : turn(t)).toEqual([...want]));
});

describe("allergens in text and structured values", () => {
  it.each([["neither eggs nor milk are allowed", ["dairy", "egg"]], ["neither milk nor peanuts are safe for my son", ["dairy", "peanut"]], ["allergic to peanuts, oh and milk", ["dairy", "peanut"]], ["allergic to eggs, oh also milk", ["dairy", "egg"]]] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each([["oh and milk", ["dairy"]], ["wait and eggs", ["egg"]], ["hmm and fish too", ["fish"]]] as const)("structured %j → %j", (v, want) => expect(normaliseAllergens([v])).toEqual([...want]));
  it("a long run of spaces in a structured value is instant", () => {
    const t0 = performance.now();
    normaliseAllergens(["peanuts" + " ".repeat(3990) + "x"]);
    expect(performance.now() - t0).toBeLessThan(100);
  });
});

describe("status check", () => {
  it.each(["Let me check whether it has been delivered.", "I'll confirm whether your order was delivered.", "Could you confirm it was delivered?", "Last time it was delivered late; this one is still being prepared.", "Your second order has been delivered."])("%j isn't a claim about this order", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBeUndefined());
  it.each([["Your order is out for delivery, unlike last time.", "OUT_FOR_DELIVERY"], ["I can confirm your order has been delivered.", "DELIVERED"]] as const)("%j claims %s", (r, c) => expect(statusClaimMismatch(r, "PREPARING")).toBe(c));
});

describe("picks: only a real correction moves the pick", () => {
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names;
  it.each([
    ["the first one but no spice, last time it was too spicy", "Masala Dosa"], ["the first one, rather spicy, last one was bland", "Masala Dosa"], ["the first one, no not the second", "Masala Dosa"], ["second one please, and no I don't want the first", "Idli Sambar"],
    ["the second one, sorry the last few days were busy", "Idli Sambar"], ["the first one, oh wait, the second", "Idli Sambar"], ["the second... no the first", "Masala Dosa"],
  ] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toEqual([d]));
  it("'the first one, wait is the second one cheaper?' picks nothing", () => expect(pick("the first one, wait is the second one cheaper?")).toBeUndefined());
});

describe("a one-dish lift keeps the cap", () => {
  const pad = " We are planning a get together at home with some friends and family and would love a nice spread of food that everyone can enjoy, including a few starters, some mains, and maybe something sweet at the end if there is room for it in the plan.".repeat(4);
  it.each(["no budget limit for the order of desserts.", "no budget limit for my order of sweets.", "no budget limit for the whole lot of drinks."])("'%s' keeps ₹800", (e) => expect(limitsFromMessage(`Budget under 800.${pad} Actually ${e}`).maxTotal).toBe(800));
});
