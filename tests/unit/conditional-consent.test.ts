import { describe, expect, it } from "vitest";
import { isAffirmative } from "@/agent/gates";

// A yes with a condition attached is not a yes: the condition has to be checked first, and code
// can't know it holds. Each of these must leave the preview unconfirmed.
const CONDITIONAL = [
  "yes if it's under ₹300",
  "yes if it comes in 30 minutes",
  "ok if there are no peanuts",
  "sure, as long as it's veg",
  "yes but only if it's not spicy",
  "go ahead provided it's under 500",
  "yes, unless it has dairy",
  "fine if delivery is free",
  "haan agar 300 se kam hai",
  "theek hai agar teekha nahi hai",
  "yes assuming it's jain",
  "ok on condition it arrives by 8",
  "yes if you're sure it's safe",
  "place it if it's still open",
  "confirm only if the total is the same",
];
const PLAIN = ["yes", "yes please", "haan", "ok place it", "go ahead", "theek hai, order kar do"];

describe("a yes with a condition is not a yes", () => {
  it.each(CONDITIONAL)("%s", (t) => expect(isAffirmative(t)).toBe(false));
  it.each(PLAIN)("%s is still a yes", (t) => expect(isAffirmative(t)).toBe(true));
});
