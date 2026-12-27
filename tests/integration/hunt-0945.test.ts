import { describe, expect, it } from "vitest";
import { tidyInput } from "@/lib/commerce/catalogue";
import { limitsFromMessage, limitsFromTurn, statusClaimMismatch } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromTurn(t, "").avoidAllergens ?? [])].sort();

describe("an ellipsis before an allergen keeps the list going", () => {
  it.each([
    ["allergic to peanuts... dairy", ["dairy", "peanut"]], ["allergic to peanuts...dairy...eggs", ["dairy", "egg", "peanut"]], ["peanuts... milk allergy", ["dairy", "peanut"]], ["egg... and peanut allergy", ["egg", "peanut"]],
    ["mujhe moongphali... aur doodh se allergy hai", ["dairy", "peanut"]], ["no peanuts... or dairy please, allergy", ["dairy", "peanut"]], ["allergic to peanuts... milk, eggs", ["dairy", "egg", "peanut"]], ["allergic to peanuts... chicken", ["peanut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it("a run of 20,000 dots is instant", () => {
    const t0 = performance.now();
    tidyInput(".".repeat(20000));
    expect(performance.now() - t0).toBeLessThan(100);
  });
});

describe("'neither X nor Y' said as fine is not an allergy", () => {
  it.each(["neither peanuts nor dairy bother me", "neither eggs nor milk is an issue", "neither peanut nor egg bothers him", "neither peanuts nor dairy is a problem"])("%s → nothing", (t) => expect(so(t)).toEqual([]));
  it("'neither peanuts, nor dairy' as a request still avoids both", () => expect(so("neither peanuts, nor dairy")).toEqual(["dairy", "peanut"]));
});

describe("a closing phrase mid-answer keeps what came before and any add-on", () => {
  const turn = (t: string) => [...(limitsFromTurn(t, "Any food allergies I should know about?").avoidAllergens ?? [])].sort();
  it.each([
    ["peanuts that's all i know of", ["peanut"]], ["peanuts that's all, oh wait, and milk", ["dairy", "peanut"]], ["peanuts that's it, wait, milk too", ["dairy", "peanut"]], ["peanuts nothing more, oh and eggs", ["egg", "peanut"]],
    ["peanuts and nothing more, actually milk too", ["dairy", "peanut"]], ["shellfish that's it, sorry, and fish", ["fish", "shellfish"]], ["eggs that's it - oh, and soy", ["egg", "soy"]], ["peanuts and that's it, also dairy", ["dairy", "peanut"]],
  ] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
});

describe("status check: only another *order* is skipped", () => {
  it.each(["Your order is out for delivery — you're the first stop.", "First things first: your order has been delivered.", "At last, your order has been delivered.", "Your order has been delivered, along with the other items.", "Order delivered! Enjoy."])("%j is checked", (r) => expect(statusClaimMismatch(r, "PLACED")).toBeDefined());
  it.each(["Your previous order was delivered on time.", "It was delivered yesterday.", "Your first order was cancelled."])("%j is about another order", (r) => expect(statusClaimMismatch(r, "PLACED")).toBeUndefined());
});

describe("long messages: whole-order lifts and corrections", () => {
  const pad = " We are planning a get together at home with some friends and family and would love a nice spread of food that everyone can enjoy, including a few starters, some mains, and maybe something sweet at the end if there is room for it in the plan.".repeat(4);
  it("'actually no budget limit for the whole order' lifts the cap", () => expect(limitsFromMessage(`Under 300.${pad} Actually no budget limit for the whole order.`).maxTotal).toBeUndefined());
  it("'turns out we are 2' corrects the headcount", () => expect(limitsFromMessage(`We are 4.${pad} Turns out we are 2 people.`).people).toBe(2));
  it("'rather spicy food please, 500 is the limit' doesn't raise a ₹300 cap", () => expect(limitsFromMessage(`Under 300.${pad} Rather spicy food please, 500 is the limit.`).maxTotal).toBe(300));
});
