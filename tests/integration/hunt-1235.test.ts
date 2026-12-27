import { describe, expect, it } from "vitest";
import { limitsFromTurn, referencedOption, statusClaimMismatch } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const turn = (t: string) => [...(limitsFromTurn(t, "Any allergies?").avoidAllergens ?? [])].sort();

describe("a first sentence that starts the answer doesn't turn the list into an order", () => {
  it.each([
    ["I'm allergic to a few things. Peanuts and eggs.", ["egg", "peanut"]], ["I have a couple of allergies. Peanuts and shellfish.", ["peanut", "shellfish"]], ["My wife has allergies. Gluten and dairy.", ["dairy", "gluten"]], ["Yes, a couple. Peanuts and eggs.", ["egg", "peanut"]],
    ["We do. Shellfish.", ["shellfish"]], ["Sadly yes. Gluten.", ["gluten"]], ["Just one. Peanuts.", ["peanut"]], ["Yes, quite a few. Gluten, dairy and soy, thanks.", ["dairy", "gluten", "soy"]],
    ["Peanuts. Eggs please.", ["egg", "peanut"]], ["Peanuts. Also eggs please.", ["egg", "peanut"]], ["Yes. Eggs please.", ["egg"]], ["No allergies. Eggs though, thanks.", ["egg"]], ["Nope, none. Eggs, I forgot, thanks.", ["egg"]], ["Sure. Peanuts please.", ["peanut"]], ["Let me think. Peanuts.", ["peanut"]],
  ] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
  it.each(["No allergies, thanks. Prawns please.", "Not that I know of. Prawns please.", "Ok. Prawns please.", "No. Just prawns please."])("%j → nothing", (t) => expect(turn(t)).toEqual([]));
  it.each([["nothing besides peanuts. prawns please", ["peanut"]], ["Only peanuts. Eggs please.", ["peanut"]]] as const)("a closed list: %j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
});

describe("status and picks", () => {
  it.each(["Order delivered at 7:58.", "Delivered at 7:45 pm, enjoy!", "Delivered by the rider just now."])("%j claims DELIVERED", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBe("DELIVERED"));
  it("'out for delivery, pay the amount in cash' is checked", () => expect(statusClaimMismatch("Order is out for delivery, pay the amount in cash.", "PREPARING")).toBe("OUT_FOR_DELIVERY"));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names;
  it.each([["the first one, actually the second one is better", "Idli Sambar"], ["no wait, the second one is cheaper", "Idli Sambar"], ["the first one, sorry, the second one thanks", "Idli Sambar"], ["the third one, actually the first one wala", "Masala Dosa"], ["the second one, sorry the first one has eggs", "Idli Sambar"]] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toEqual([d]));
});

describe("nineteenth hunt", () => {
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names;
  it.each([["the first one, oh wait, the second one", "Idli Sambar"], ["The first one. No wait, the last one.", "Medu Vada"], ["second one, wait no, first one", "Masala Dosa"], ["first one, sorry, the second one!", "Idli Sambar"]] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toEqual([d]));
  it.each([["Delivered by about 8:40 PM.", "PREPARING"], ["Your order is being prepared. Delivered at your doorstep in ~25 min.", "PREPARING"], ["Your order has been cancelled. The amount is on its way back to your account.", "CANCELLED"]] as const)("%j (%s) is fine", (r, a) => expect(statusClaimMismatch(r, a)).toBeUndefined());
  it.each(["Great. Prawns please.", "Sounds good. Eggs please.", "Sure. 2 prawns please"])("%j is an order", (t) => expect(turn(t)).toEqual([]));
  it("'Sure. Peanuts please.' is still an answer", () => expect(turn("Sure. Peanuts please.")).toEqual(["peanut"]));
});
