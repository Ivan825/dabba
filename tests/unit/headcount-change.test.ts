import { describe, expect, it } from "vitest";
import { applyMessageLimits, headcountChange, limitsFromMessage, removalAllowed } from "@/agent/gates";

describe("someone leaving or joining a group order", () => {
  it.each([
    ["one of the chicken guys isn't coming", -1, 3], ["one person dropped out", -1, 3], ["Rahul can't make it", -1, 3], ["one less person", -1, 3], ["two of them aren't coming", -2, 2],
    ["add one more person", 1, 5], ["2 more friends are joining", 2, 6], ["my sister is joining too", 1, 5],
  ] as const)("%s → %i (4 becomes %i)", (t, delta, after) => {
    expect(headcountChange(t)).toBe(delta);
    expect(applyMessageLimits({ people: 4 }, limitsFromMessage(t)).limits.people).toBe(after);
  });
  it.each(["I'm not coming", "I can't make it to the gym", "one more biryani", "the restaurant isn't coming up", "the otp isn't coming"])("%s changes nothing", (t) => {
    expect(headcountChange(t)).toBeUndefined();
    expect(applyMessageLimits({ people: 4 }, limitsFromMessage(t)).limits.people).toBe(4);
  });
  it("someone leaving allows taking a plate out; someone joining doesn't", () => {
    expect(removalAllowed("Rahul isn't coming", "")).toBe(true);
    expect(removalAllowed("2 more friends are joining", "")).toBe(false);
  });
  it("with no headcount set, a change sets none", () => expect(applyMessageLimits({}, limitsFromMessage("one person dropped out")).limits.people).toBeUndefined());
  it("an absolute count wins", () => expect(applyMessageLimits({ people: 4 }, limitsFromMessage("now we are 6")).limits.people).toBe(6));
});

import { relativeQuantity } from "@/agent/gates";
describe("'same for me', 'that too'", () => {
  it.each(["same for me", "same as him", "I'll have that too", "me too", "mere liye bhi", "same for my wife"])("%s → one more of the dish", (t) => expect(relativeQuantity(t, 1)).toBe(2));
  it("'the same restaurant' is not a quantity", () => expect(relativeQuantity("from the same restaurant", 1)).toBeUndefined());
});
