import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn, referencedOption, statusClaimMismatch } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const turn = (t: string, q = "Any allergies?") => [...(limitsFromTurn(t, q).avoidAllergens ?? [])].sort();

describe("an order sentence after a non-allergy sentence is an order", () => {
  it.each(["No allergies, thanks. Prawns please.", "No allergies at all. Prawns please.", "Not that I know of. Prawns please.", "Nope, none. Prawns please.", "I don't have any allergies. Prawns please.", "All good. Prawns please.", "Ok. Prawns please.", "Just checking. Prawns?", "No. Just prawns please.", "No allergies. Oh and prawns please."])("%j → nothing", (t) => expect(turn(t)).toEqual([]));
  it("'nothing besides peanuts. prawns please' → peanut (the list was closed)", () => expect(turn("nothing besides peanuts. prawns please")).toEqual(["peanut"]));
  // Ambiguous ("Peanuts. Eggs please." is two allergies to some, an allergy and an order to others): read safe.
  it("'Peanuts. Prawns please.' keeps both (ambiguous, read the safe way)", () => expect(turn("Peanuts. Prawns please.")).toEqual(["peanut", "shellfish"]));
});

describe("allergies in multi-sentence answers are kept", () => {
  it.each([
    ["Not really. Just peanuts.", ["peanut"]], ["Yes. Peanuts. What do you recommend?", ["peanut"]], ["No allergies. Peanuts though.", ["peanut"]], ["Nothing but peanuts. Oh and milk.", ["dairy", "peanut"]], ["Nothing else. Peanuts though. Thanks!", ["peanut"]],
    ["Nothing else, thanks. Peanuts though", ["peanut"]], ["eggs please", ["egg"]], ["nothing serious. Just peanuts.", ["peanut"]], ["Nothing else, thanks. Oh wait, eggs too", ["egg"]],
  ] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
  it("'that's it thanks, eggs though' after 'Any other allergies?' → egg", () => expect(turn("that's it thanks, eggs though", "Any other allergies?")).toEqual(["egg"]));
  it("'No allergies, thanks... eggs too' with no question → egg", () => expect(turn("No allergies, thanks... eggs too", "")).toEqual(["egg"]));
});

describe("picks: a reason naming another option is not a correction", () => {
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names;
  it.each([["the second one, sorry the first one has eggs", "Idli Sambar"], ["the second one please, sorry the first one is sold out", "Idli Sambar"], ["the third one, nah the first one isn't veg", "Medu Vada"], ["the second one, sorry I'm on the first floor", "Idli Sambar"], ["the first one, sorry, the second", "Idli Sambar"], ["make it the third instead", "Medu Vada"]] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toEqual([d]));
});

describe("status estimates and refunds; whole-order lifts", () => {
  it.each([["Your order is being prepared - delivered in about 25 minutes.", "PREPARING"], ["Order placed - delivered in 40 minutes, ETA 8:10.", "PLACED"], ["Cancelled - your refund is on the way.", "CANCELLED"]] as const)("%j (%s) is fine", (r, a) => expect(statusClaimMismatch(r, a)).toBeUndefined());
  it.each(["no budget limit for this order", "price is no issue, it's for my birthday", "no budget limit for my family"])("'%s' lifts the cap", (t) => expect(limitsFromMessage(t).liftTotal).toBe(true));
  it.each(["no budget limit for the dessert", "no budget limit for my mom's dish"])("'%s' doesn't", (t) => expect(limitsFromMessage(t).liftTotal).toBeUndefined());
});

describe("an answer given as yes + allergen + please", () => {
  it.each([["haan. moongphali please", ["peanut"]], ["Yes. Peanuts please.", ["peanut"]], ["Yes. Peanuts and eggs, thanks.", ["egg", "peanut"]], ["Peanuts. Eggs too, thanks!", ["egg", "peanut"]]] as const)("%j → %j", (t, want) => expect([...(limitsFromTurn(t, "Any allergies?").avoidAllergens ?? [])].sort()).toEqual([...want]));
});
