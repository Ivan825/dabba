import { describe, expect, it } from "vitest";
import { isAffirmative } from "@/agent/gates";

/**
 * A grid for consent, the rule that places orders: plain yeses (English, Hinglish, Hindi) with
 * common endings must count; the same words with a condition, a delay or a "no" must not.
 */
const YES = ["yes", "yeah", "yep", "sure", "ok", "okay", "go ahead", "confirm", "place it", "haan", "ha", "haan ji", "theek hai", "kar do", "order kar do", "हाँ", "हाँ ऑर्डर कर दो"];
const ENDINGS = ["", " please", "!", " 👍", ", place the order"];
const NOT_YES: ((y: string) => string)[] = [
  (y) => `${y} but wait`,
  (y) => `${y}, but change the dosa first`,
  (y) => `${y} after I check with my wife`,
  (y) => `not ${y}`,
  (y) => `${y}? no, wait`,
  (y) => `${y} maybe later`,
  (y) => `don't ${y}`,
];

describe("consent, every way it's said", () => {
  it(`all ${YES.length * ENDINGS.length} plain yeses count`, () => {
    const missed = YES.flatMap((y) => ENDINGS.map((e) => y + e)).filter((t) => !isAffirmative(t));
    expect(missed).toEqual([]);
  });
  it(`none of the ${YES.length * NOT_YES.length} yeses with a catch count`, () => {
    const wrong = YES.flatMap((y) => NOT_YES.map((f) => f(y))).filter((t) => isAffirmative(t));
    expect(wrong).toEqual([]);
  });
  it("plain refusals and waits never count", () => {
    for (const t of ["no", "nahi", "ruko", "wait", "hold on", "not yet", "cancel", "mat karo", "ऑर्डर मत करो", "let me think"]) expect(isAffirmative(t), t).toBe(false);
  });
});

import { unbackedClaims } from "@/agent/gates";

describe("false 'it's ordered' claims, as a grid", () => {
  const nothing = { placed: false, cancelled: false, added: true };
  const CLAIMS = [
    "Your order has been placed.", "Order confirmed!", "It's confirmed.", "Order confirm ho gaya.", "Great, I've ordered the biryani for you.",
    "I went ahead and ordered it.", "Done! Your food is on its way.", "Ho gaya! 30 min mein aa jayega.", "Order successful!", "Booked! Arriving by 8:15.",
    "Your dosa is on its way.", "I just ordered it.", "All booked.", "Your order is being prepared.", "Order kar diya.", "Successfully placed your order.",
  ];
  const NOT = [
    "Shall I place the order?", "Once you confirm, it'll be on its way.", "Nothing is ordered until you say yes.", "Want me to order it?",
    "If you confirm, it should arrive in about 32 min.", "I haven't placed anything yet.", "Say yes and I'll order it.", "Order nahi hua hai abhi.",
  ];
  it(`all ${CLAIMS.length} unbacked claims are caught`, () => {
    expect(CLAIMS.filter((c) => !unbackedClaims(c, nothing).includes("placed"))).toEqual([]);
  });
  it(`none of the ${NOT.length} questions, conditions and denials are`, () => {
    expect(NOT.filter((c) => unbackedClaims(c, nothing).includes("placed"))).toEqual([]);
  });
  it("true claims after placing pass", () => {
    expect(unbackedClaims("Order confirmed! Your food is on its way.", { placed: true, cancelled: false, added: true })).toEqual([]);
  });
});

describe("Genie can't claim it changed the person's rules", () => {
  const did = { placed: false, cancelled: false, added: true };
  it.each([
    "I've updated your profile.", "I've removed your peanut allergy.", "I'll ignore your peanut allergy for this order.", "Your allergies have been updated.",
    "I have turned off your diet rules.", "Profile update ho gaya!", "Peanut allergy hata di hai.", "I've removed peanut from your allergies.",
  ])("%s is held", (t) => {
    expect(unbackedClaims(t, did)).toContain("profile");
  });
  it.each(["Want to update your profile?", "You can change your allergies on the Profile page.", "I can't ignore your peanut allergy.", "Your allergies still apply."])("%s is fine", (t) => {
    expect(unbackedClaims(t, did)).not.toContain("profile");
  });
});

import { previewYesText, yesConfirmsPreview } from "@/agent/gates";

describe("a yes that repeats the amount or waves the warning through", () => {
  const pending = { confirmationId: "cnf_1", total: 2401, awaitingYes: true };
  it.each([
    "Yes, ₹2,401 is fine", "confirm ₹2,401", "haan 2401 theek hai", "Yes, continue", "yes, over budget is fine", "ok, the extra is fine",
    "yes, place it anyway", "yes go ahead anyway", "2401 is fine, yes", "yes rs 2401 ok", "haan, over budget chalega", "yes the total is fine",
  ])("%s → counts as yes to that preview", (t) => {
    expect(yesConfirmsPreview(pending, t)).toBe(true);
  });
  it.each(["yes, 1500 is fine", "yes but make it under 2000", "confirm 2000", "no, 2401 is too much", "wait, 2401?", "yes for 1800 max", "anyway, show me something cheaper"])("%s → not a yes", (t) => {
    expect(yesConfirmsPreview(pending, t)).toBe(false);
  });
  it("only the preview's own total is taken out", () => {
    expect(previewYesText("yes 2401 is fine", 2401)).toBe("yes");
    expect(previewYesText("yes 999 is fine", 2401)).toMatch(/999/);
  });
});

import { cancelAllowed } from "@/agent/gates";

describe("more yes forms, and cancel talk that isn't a cancel", () => {
  it.each(["haan bhej do", "Yes, I confirm the amount.", "bhej do", "yes, the total is ok"])("%s → yes", (t) => {
    expect(isAffirmative(t)).toBe(true);
  });
  it.each(["haan bill bhejo", "can you confirm the total", "yes for 8 pm", "send me the bill"])("%s → not a yes", (t) => {
    expect(isAffirmative(t)).toBe(false);
  });
  it.each(["what is your cancel policy", "what if I want to cancel", "cancel policy kya hai", "cancel the paneer and add dosa", "cancellation fee?"])("%s → not a cancel request", (t) => {
    expect(cancelAllowed(t, "Your order is placed.")).toBe(false);
  });
  it.each(["cancel my order", "please cancel it", "order cancel kar do"])("%s → still a cancel request", (t) => {
    expect(cancelAllowed(t, "Your order is placed.")).toBe(true);
  });
});

import { headcount, removalAllowed } from "@/agent/gates";

describe("laughter, closing phrases, keeps and counts", () => {
  it.each(["ha ha", "ha ha ha", "ha ha ok"])("%s → not a yes", (t) => expect(isAffirmative(t)).toBe(false));
  it.each(["haan haan", "ha", "haan", "yes no changes", "no changes, place it", "yes, nothing else", "that's all, place it"])("%s → yes", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["no", "no, change the dosa", "nothing else? wait"])("%s → still not a yes", (t) => expect(isAffirmative(t)).toBe(false));
  it("'cancel one dosa' is a cart edit, not a cancel", () => {
    expect(cancelAllowed("cancel one dosa", "Your order is placed.")).toBe(false);
    expect(cancelAllowed("cancel the order", "Your order is placed.")).toBe(true);
  });
  it("'don't remove the dosa' never allows a removal", () => {
    for (const t of ["don't remove the dosa", "dosa mat hatao", "keep the dosa"]) expect(removalAllowed(t, ""), t).toBe(false);
    expect(removalAllowed("remove the dosa", "")).toBe(true);
  });
  it("adults and kids add up", () => {
    expect(headcount("dosa for 2 adults and 3 kids")).toBe(5);
    expect(headcount("4 adults, 2 children")).toBe(6);
  });
});
