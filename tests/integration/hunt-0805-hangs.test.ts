import { beforeAll, describe, expect, it } from "vitest";
import { interpretQuery, readAllergyLists, searchRestaurants } from "@/lib/commerce/catalogue";
import { allergyAnswer, limitsFromMessage, limitsFromTurn, referencedOption, statedQuantity } from "@/agent/gates";
import { defaultAddress } from "@/lib/geo";

process.env.GENIE_MODEL_READER = "0";
const fast = (f: () => unknown, ms = 250) => {
  const t0 = performance.now();
  f();
  return performance.now() - t0 < ms;
};

describe("no input can hang a reader", () => {
  // The first call compiles every reader regex; time the readers, not the warm-up.
  beforeAll(() => { limitsFromTurn("allergic to peanuts and eggs", "Any allergies?"); limitsFromMessage("no peanuts please"); });
  it.each([20, 30, 60, 200])("'and aur' × %d reads fast (was exponential)", (k) => expect(fast(() => limitsFromTurn("allergic to " + "and aur ".repeat(k), "Any allergies?"))).toBe(true));
  it.each(["and plus ", "and nor ", "aur plus ", "and & "])("'%s' runs read fast", (sep) => expect(fast(() => { limitsFromMessage("no " + sep.repeat(150) + "peanuts"); interpretQuery(sep.repeat(150), {}); readAllergyLists(sep.repeat(150)); })).toBe(true));
  it("a padded search query reads fast", async () => {
    const t0 = performance.now();
    await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress("Delhi") } as never, { query: "and aur ".repeat(300), limit: 3 } as never);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
  it("statedQuantity on a long space run is fast", () => expect(fast(() => statedQuantity("2" + " ".repeat(1980) + "masala dosa", "Masala Dosa"))).toBe(true));
  it.each(["aur, and nahi", "plus, aur mat", "allergic to and aur and aur and aur and aur  nahi"])("'%s' doesn't throw", (t) => expect(() => limitsFromTurn(t, "Any allergies?")).not.toThrow());
  it("a lead word with brackets can't break the answer reader", () => expect(() => allergyAnswer("eggs) (", "Any allergies?")).not.toThrow());
});

describe("long messages and closing words keep the allergy", () => {
  const long = "Hi! It's my daughter's birthday tomorrow and we're planning a small party at home for about 8 people, mostly kids and a few adults. We'd love a mix of snacks and mains, something everyone will enjoy, nothing too fancy. Please keep the total around 3000 rupees if you can. The kids love noodles and fried rice and the adults would like some biryani and maybe a curry or two. Delivery by 7 pm would be ideal because the party starts at 7:30 and we need time to set up. Also some dessert would be great, gulab jamun or brownies maybe. Oh and one important thing: my niece is allergic to cashews and peanuts, so please keep those out.";
  it("an allergy at the end of a 630-character message is read", () => expect(limitsFromMessage(long)).toMatchObject({ avoidAllergens: ["peanut", "tree_nut"], maxTotal: 3000, people: 8 }));
  it("padding can't push an allergy past the cap", () => expect(limitsFromMessage("biryani" + " .".repeat(400) + " allergic to peanuts").avoidAllergens).toEqual(["peanut"]));
  const turn = (t: string) => limitsFromTurn(t, "Any allergies I should know about?").avoidAllergens ?? [];
  it.each([["Peanuts. No others.", ["peanut"]], ["peanuts. no other allergies", ["peanut"]], ["peanuts. no more", ["peanut"]], ["sesame. nope.", ["sesame"]], ["dairy. nope that's it", ["dairy"]], ["Milk. Nothing more.", ["dairy"]], ["eggs. I eat chicken though", ["egg"]], ["peanuts. not allergic to anything else", ["peanut"]], ["Eggs. No allergies though", []], ["peanuts? no, none", []]] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
});

describe("allergy lists with dashes, long brackets and emoji", () => {
  const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();
  it.each([["allergic to peanuts - curd", ["dairy", "peanut"]], ["allergic to peanuts: curd", ["dairy", "peanut"]], ["allergic to peanuts (my son, he is 4 years old and gets hives badly), milk and eggs", ["dairy", "egg", "peanut"]], ["allergic to peanuts (severe, milk and eggs", ["dairy", "egg", "peanut"]], ["allergic to peanuts 🥜 and milk 🥛", ["dairy", "peanut"]], ["allergic to peanuts - egg fried rice", ["peanut"]]] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  it.each(["would the first one be good for my son?", "first one or second one?", "will the first one be enough for 2?", "the second one, any egg in it?", "first one nut free?", "second one comes with raita?"])("'%s' picks nothing", (t) => expect(referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])).toBeUndefined());
});
