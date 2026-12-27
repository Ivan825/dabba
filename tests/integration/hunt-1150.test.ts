import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn, referencedOption, statusClaimMismatch } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromTurn(t, "").avoidAllergens ?? [])].sort();
const turn = (t: string, q = "Any allergies?") => [...(limitsFromTurn(t, q).avoidAllergens ?? [])].sort();

describe("short answers of several sentences, read sentence by sentence", () => {
  it.each([
    ["No allergies... peanuts though", ["peanut"]], ["nothing besides peanuts", ["peanut"]], ["none besides peanuts", ["peanut"]], ["Nothing but peanuts. Can you suggest something?", ["peanut"]], ["nothing but peanuts. 2 dosas please", ["peanut"]],
    ["Not really. Just peanuts.", ["peanut"]], ["nothing serious. Just peanuts.", ["peanut"]], ["Yes. Peanuts. What do you recommend?", ["peanut"]], ["Yes - peanuts and milk. Suggest something?", ["dairy", "peanut"]], ["No allergies. Peanuts though.", ["peanut"]],
    ["Nothing but peanuts. Oh and milk.", ["dairy", "peanut"]], ["not really... just peanuts", ["peanut"]], ["that's it, just peanuts, thanks", ["peanut"]],
  ] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
  it.each(["No allergies. Prawns please.", "No. Egg biryani please.", "that's it, prawns please", "Eggs. No allergies though", "peanuts? no, none", "eggs? no, I eat eggs"])("%j → nothing", (t) => expect(turn(t)).toEqual([]));
  it.each(["Nothing else, thanks. Oh wait, eggs too", "that's it thanks, oh and eggs", "that's all, eggs as well thanks"])("afterthought %j → egg", (t) => expect(turn(t, "Got it, peanuts noted. Any other allergies?")).toEqual(["egg"]));
  it("'Anything else I should avoid?' is an allergy question", () => expect(turn("eggs too", "Anything else I should avoid?")).toEqual(["egg"]));
});

describe("ellipsis after a denial elsewhere", () => {
  it.each([
    ["I have no allergies but my daughter is allergic to peanuts... milk & eggs", ["dairy", "egg", "peanut"]], ["nothing fried. allergic to peanuts... milk n eggs", ["dairy", "egg", "peanut"]], ["no restrictions except peanuts... also milk", ["dairy", "peanut"]], ["I'm allergic to peanuts... also milk please", ["dairy", "peanut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it("'no allergies at all... prawns please' → nothing", () => expect(so("no allergies at all... prawns please")).toEqual([]));
});

describe("status, picks and one-dish lifts", () => {
  it.each(["Your order has been delivered, just like last time!", "Can you check the door — your order has been delivered.", "Not to worry, your order has been delivered."])("%j claims DELIVERED", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBe("DELIVERED"));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  it.each([["the first one, sorry, the second", "Idli Sambar"], ["the second one, or rather the first", "Masala Dosa"], ["the first one, nah the second", "Idli Sambar"], ["make it the third instead", "Medu Vada"], ["the second one, sorry the last few days were busy", "Idli Sambar"]] as const)("'%s' picks %s", (t, d) => expect(referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names).toEqual([d]));
  it("'no budget limit for the dessert' lifts nothing, in any turn", () => expect(limitsFromMessage("no budget limit for the dessert").liftTotal).toBeUndefined());
  it("'no budget limit' lifts", () => expect(limitsFromMessage("no budget limit").liftTotal).toBe(true));
});
