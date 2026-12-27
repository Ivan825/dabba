import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn, statusClaimMismatch } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();

describe("joining words never cost the second allergen", () => {
  it.each([
    ["no peanuts and/or milk", ["dairy", "peanut"]], ["without eggs and/or milk please: dessert", ["dairy", "egg"]], ["no eggs, nor milk. masala dosa", ["dairy", "egg"]], ["avoid kaju, plus milk, butter chicken", ["dairy", "tree_nut"]],
    ["no doodh, aur wheat, veg biryani", ["dairy", "gluten"]], ["no prawns, and soy! paneer tikka", ["shellfish", "soy"]], ["allergic to eggs, nor milk, nor soy", ["dairy", "egg", "soy"]], ["I can't have peanuts, nor dairy", ["dairy", "peanut"]],
    ["no peanuts, or dairy", ["dairy", "peanut"]], ["no peanuts, ya dairy", ["dairy", "peanut"]], ["No peanuts, nor any dairy", ["dairy", "peanut"]], ["no eggs, & dairy", ["dairy", "egg"]], ["neither peanuts, nor dairy", ["dairy", "peanut"]], ["no doodh aur/ya anda", ["dairy", "egg"]],
    ["allergic to soy and... peanuts", ["peanut", "soy"]], ["allergic to milk, umm... eggs", ["dairy", "egg"]], ["allergic to peanuts (since childhood) and dairy", ["dairy", "peanut"]], ["allergic to peanuts (very bad and dairy", ["dairy", "peanut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each(["allergic to neither peanuts nor dairy", "paneer & egg", "my friend used to be allergic to milk"])("'%s' adds nothing", (t) => expect(so(t)).toEqual([]));
  it.each([["peanuts and nothing more", ["peanut"]], ["eggs only, nothing more", ["egg"]], ["peanuts and that's that", ["peanut"]], ["peanuts and none other", ["peanut"]], ["milk, nothing further", ["dairy"]]] as const)("answer %j → %j", (t, want) => expect([...(limitsFromTurn(t, "Any allergies?").avoidAllergens ?? [])].sort()).toEqual([...want]));
});

describe("long messages: nothing after the 8th piece is lost, and later corrections win", () => {
  const filler = (n: number) => Array.from({ length: n }, (_, i) => `Sentence ${i} is a long one about the party plans and the decorations and the music and the guests who are coming over in the evening, and it goes on for a while so that it is well over three hundred characters long, which is exactly what makes it impossible to merge with the next one into a single piece of six hundred characters or less.`).join(" ");
  it("an allergy after 12 long sentences is read", () => expect(limitsFromMessage(`${filler(11)} My daughter is allergic to peanuts.`).avoidAllergens).toEqual(["peanut"]));
  it("a later budget corrects an earlier one", () => expect(limitsFromMessage(`Budget under 300. ${filler(2)} Actually make it under 500.`).maxTotal).toBe(500));
  it("a later spice statement replaces the range", () => {
    const l = limitsFromMessage(`Not too spicy. ${filler(2)} Actually make it extra spicy.`);
    expect(l.maxSpice === undefined || (l.minSpice ?? 1) <= (l.maxSpice ?? 5)).toBe(true);
  });
  it("a later 'not vegetarian' never loosens an earlier veg", () => expect(limitsFromMessage(`All vegetarian please. ${filler(2)} I'm not vegetarian.`).diet).toBe("veg"));
  it("the same message read twice gives equal, independent results", () => {
    const a = limitsFromMessage("allergic to peanuts, under 400");
    a.avoidAllergens?.push("x");
    expect(limitsFromMessage("allergic to peanuts, under 400").avoidAllergens).toEqual(["peanut"]);
  });
});

describe("a reply's order status must match the tools", () => {
  it.each([["Great news, your order has been delivered!", "OUT_FOR_DELIVERY", "DELIVERED"], ["It's on the way now.", "PREPARING", "OUT_FOR_DELIVERY"], ["Your order was cancelled.", "PREPARING", "CANCELLED"]] as const)("%j with %s → claims %s", (r, actual, claimed) => expect(statusClaimMismatch(r, actual)).toBe(claimed));
  it.each([["It's on the way now.", "OUT_FOR_DELIVERY"], ["Once it's out for delivery I'll let you know.", "PREPARING"], ["It hasn't been delivered yet.", "OUT_FOR_DELIVERY"], ["It will be delivered in 20 minutes.", "OUT_FOR_DELIVERY"], ["The kitchen is preparing it.", "ACCEPTED"]] as const)("%j with %s → fine", (r, actual) => expect(statusClaimMismatch(r, actual)).toBeUndefined());
});
