import { describe, expect, it } from "vitest";
import { interpretQuery } from "@/lib/commerce/catalogue";
import { limitsFromMessage, limitsFromTurn, statusClaimMismatch } from "@/agent/gates";
import { quickest } from "../helpers/timing";

process.env.GENIE_MODEL_READER = "0";
const fast = (s: string) =>
  quickest(s, (x) => {
    limitsFromMessage(x);
    interpretQuery(x, {});
  }, 250);

describe("plain comma lists can't hang the reader (was 2^n)", () => {
  it.each([
    ["peanuts, dairy, eggs, ".repeat(10)], ["peanuts, dairy, eggs, ".repeat(28)], ["peanuts... dairy... eggs... ".repeat(9)],
    ["peanuts, dairy, eggs, soy, wheat, sesame, mustard, fish, shrimp, crab, almonds, cashews, walnuts, pistachios, hazelnuts, coconut, kiwi, mango, banana, apple, celery, corn, oats, rice, chicken, beef"],
  ])("%s… reads in under 250 ms", (s) => expect(fast(s)).toBeLessThan(250));
});

describe("long messages: stray numbers don't change limits; corrections do", () => {
  const pad = " We are planning a get together at home with some friends and family and would love a nice spread of food that everyone can enjoy, including a few starters, some mains, and maybe something sweet at the end if there is room for it in the plan.".repeat(4);
  it.each([
    [`Keep it under ₹300.${pad} I have 900 rupees in my wallet.`, { maxTotal: 300 }], [`Keep it under ₹300.${pad} My friend paid ₹900 at another place last week.`, { maxTotal: 300 }], [`Budget under 300.${pad} Actually make it under 500.`, { maxTotal: 500 }],
    [`Deliver within 30 minutes.${pad} The party starts in 2 hours.`, { maxEtaMinutes: 30 }], [`We are 6 people.${pad} My 2 kids are allergic to peanuts.`, { people: 6 }], [`We are 6 people.${pad} Actually we're 8 now.`, { people: 8 }],
    [`No budget limit.${pad} Actually keep it under 400.`, { maxTotal: 400 }], [`Keep it under ₹300.${pad} No budget limit for the dessert though.`, { maxTotal: 300 }],
  ] as const)("%#", (t, want) => {
    const l = limitsFromMessage(t);
    expect(l).toMatchObject(want);
    if ("maxTotal" in want) expect(l.liftTotal).toBeUndefined();
  });
});

describe("pauses, jokes and closing phrases", () => {
  const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();
  it.each([["allergic to peanuts... chicken", ["peanut"]], ["allergic to dairy... kidding, order the paneer", ["dairy"]], ["allergic to peanuts... lol", ["peanut"]], ["allergic to... peanuts", ["peanut"]], ["allergic to soy and... peanuts", ["peanut", "soy"]]] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  const turn = (t: string) => [...(limitsFromTurn(t, "Any allergies or foods I should keep out?").avoidAllergens ?? [])].sort();
  it.each([["that's it, peanuts", ["peanut"]], ["nothing more, just peanuts", ["peanut"]], ["none other, dairy", ["dairy"]], ["no nothing else, only dairy", ["dairy"]], ["peanuts - nothing else. oh wait, sesame too", ["peanut", "sesame"]]] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
});

describe("order status claims", () => {
  it.each([
    ["Done! The previous order has been cancelled and your new order is placed.", "PLACED"], ["It was delivered yesterday.", "PREPARING"], ["Your last order was delivered on time; the new one is being prepared.", "PREPARING"], ["Nothing has been delivered yet; it's being prepared.", "PREPARING"],
    ["Order placed! 🎉 Your food is being prepared.", "PLACED"], ["Once it's out for delivery I'll let you know.", "PREPARING"], ["It will be delivered in 20 minutes.", "OUT_FOR_DELIVERY"],
  ] as const)("%j (%s) is fine", (r, a) => expect(statusClaimMismatch(r, a)).toBeUndefined());
  it.each([
    ["Your order has been delivered — you can rate it now.", "PREPARING", "DELIVERED"], ["It's out for delivery and should reach you in 10 minutes.", "PREPARING", "OUT_FOR_DELIVERY"], ["Delivered! Enjoy your meal.", "PREPARING", "DELIVERED"],
    ["The rider picked up your order.", "PREPARING", "OUT_FOR_DELIVERY"], ["It’s out for delivery!", "PREPARING", "OUT_FOR_DELIVERY"], ["Aapka order deliver ho gaya hai", "PREPARING", "DELIVERED"], ["I've cancelled your order.", "OUT_FOR_DELIVERY", "CANCELLED"],
  ] as const)("%j (%s) claims %s", (r, a, c) => expect(statusClaimMismatch(r, a)).toBe(c));
});
