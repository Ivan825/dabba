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
