import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn, referencedOption, statusClaimMismatch } from "@/agent/gates";
import { normaliseAllergens } from "@/lib/safety";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromTurn(t, "").avoidAllergens ?? [])].sort();
const turn = (t: string) => [...(limitsFromTurn(t, "Any food allergies I should know about?").avoidAllergens ?? [])].sort();

/** Where a message reads two ways, allergens from every reading count. */
describe("ellipsis: a part made of allergens continues the list", () => {
  it.each([
    ["allergic to peanuts... milk n eggs", ["dairy", "egg", "peanut"]], ["allergic to peanuts... milk & eggs", ["dairy", "egg", "peanut"]], ["my son is allergic to peanuts... eggs - severe", ["egg", "peanut"]], ["allergic to peanuts... egg whites", ["egg", "peanut"]],
    ["allergic to peanuts... milk btw", ["dairy", "peanut"]], ["severe allergy to cashews... milk btw", ["dairy", "tree_nut"]], ["peanuts... allergy", ["peanut"]], ["kaju... allergic hoon", ["tree_nut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each(["allergic to peanuts... chicken", "allergic to peanuts... eggs ok", "allergic to peanuts... paneer please", "allergic to peanuts... milk tea please"])("%s → peanut only", (t) => expect(so(t)).toEqual(["peanut"]));
});

describe("answers with closing phrases, read every way", () => {
  it.each([
    ["eggs that's it, 2 dosas", ["egg"]], ["milk, nothing else, biryani", ["dairy"]], ["prawns, nothing more, chicken biryani", ["shellfish"]], ["just eggs, nothing else, biryani", ["egg"]], ["nothing else but eggs", ["egg"]], ["nothing more but peanuts", ["peanut"]],
    ["yes that's all, peanuts", ["peanut"]], ["peanuts that's it, and a biryani please", ["peanut"]], ["eggs. No allergies though", []], ["paneer please", []], ["egg biryani", []],
  ] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
});

describe("'neither X nor Y'", () => {
  it.each([["neither peanuts nor milk is fine for me", ["dairy", "peanut"]], ["neither eggs nor soy is fine for my daughter", ["egg", "soy"]], ["peanuts allergy. neither milk nor gluten is fine", ["dairy", "gluten", "peanut"]], ["neither peanuts nor dairy bother me", []], ["neither peanuts nor dairy is a problem", []]] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
});

describe("status check hedges and other orders", () => {
  it.each([["I can confirm your order has been delivered.", "DELIVERED"], ["Just to confirm, your order was cancelled.", "CANCELLED"], ["Let me check — your order has been delivered.", "DELIVERED"], ["I can't wait for you to enjoy it — your order has been delivered!", "DELIVERED"], ["Your order is out for delivery, unlike last time.", "OUT_FOR_DELIVERY"]] as const)("%j claims %s", (r, c) => expect(statusClaimMismatch(r, "PREPARING")).toBe(c));
  it.each(["I can't confirm it has been delivered.", "Your previous order was delivered on time.", "It was delivered yesterday."])("%j isn't a claim about this order", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBeUndefined());
});

describe("MCP text values, picks and whole-order lifts", () => {
  it.each([["eggs nothing more", ["egg"]], ["eggs that's it", ["egg"]], ["dairy, peanuts that's it", ["dairy", "peanut"]], ["peanuts oh and milk", ["dairy", "peanut"]], ["neither milk nor eggs", ["dairy", "egg"]]] as const)("structured %j → %j", (v, want) => expect(normaliseAllergens([v])).toEqual([...want]));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  it.each([["the first one, oh wait, the second", "Idli Sambar"], ["the second... no the first", "Masala Dosa"]] as const)("'%s' picks %s", (t, d) => expect(referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names).toEqual([d]));
  const pad = " We are planning a get together at home with some friends and family and would love a nice spread of food that everyone can enjoy, including a few starters, some mains, and maybe something sweet at the end if there is room for it in the plan.".repeat(4);
  it.each(["Actually, no budget limit for the whole order please.", "Actually no budget limit for the whole family."])("'%s' lifts the cap", (e) => expect(limitsFromMessage(`Budget under 800.${pad} ${e}`).maxTotal).toBeUndefined());
  it("'… for the whole order's dessert' keeps it", () => expect(limitsFromMessage(`Budget under 800.${pad} Actually no budget limit for the whole order's dessert.`).maxTotal).toBe(800));
});
