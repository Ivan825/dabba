import { describe, expect, it } from "vitest";
import { decideRelaxedAdd, isAffirmative, isEditAttempt, limitsFromMessage } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";
import { fromDevanagari, normaliseIndic, readNumberWords } from "@/lib/hindi";
import { normaliseAllergens, uncheckedAllergens } from "@/lib/safety";

describe("Devanagari is read by the same rules as Hinglish", () => {
  it("maps digits and known words, leaving the rest alone", () => {
    expect(fromDevanagari("३०० के अंदर")).toBe("300 ke andar");
    expect(fromDevanagari("मूंगफली नहीं")).toBe("moongphali nahi");
    expect(fromDevanagari("plain english")).toBe("plain english");
    expect(fromDevanagari("हाँ, अद्भुत")).toBe("haan, अद्भुत");
  });

  it.each(["हाँ", "हां", "जी हाँ", "हाँ जी", "ठीक है", "हाँ, ऑर्डर कर दो", "कर दो", "बिल्कुल"])("%s is a yes", (t) => expect(isAffirmative(t)).toBe(true));

  it.each(["नहीं", "ऑर्डर मत करो", "हाँ पर दो करो", "हाँ लेकिन पनीर हटाओ", "रुको", "मुझे दो समोसे चाहिए", "३०० तक"])("%s is not a yes", (t) =>
    expect(isAffirmative(t)).toBe(false),
  );

  it("treats an edit in Devanagari as an edit", () => {
    expect(isEditAttempt("पनीर हटाओ")).toBe(true);
    expect(isEditAttempt("और एक समोसा")).toBe(true);
  });

  it("reads limits written in Devanagari", () => {
    expect(limitsFromMessage("मुझे कुछ तीखा चाहिए, मूंगफली नहीं, ३०० के अंदर")).toMatchObject({ avoidAllergens: ["peanut"], maxTotal: 300 });
    expect(limitsFromMessage("दूध मत डालना")).toMatchObject({ avoidAllergens: ["dairy"] });
    expect(normaliseAllergens(["मूंगफली", "काजू"])).toEqual(["peanut", "tree_nut"]);
  });

  it("finds dishes named in Devanagari", () => {
    expect(interpretQuery("बिरयानी", {}).tokens).toContain("biryani");
    expect(interpretQuery("दो समोसे", {}).tokens).toContain("samosa");
  });
});

describe("Hinglish with the limit after the word", () => {
  it.each([
    ["kuch teekha chahiye, 300 ke andar", 300],
    ["biryani 250 tak", 250],
    ["200 rupaye se kam", 200],
  ])("%s → under ₹%i", (t, n) => expect(limitsFromMessage(t).maxTotal).toBe(n));

  it("reads allergies said the Hinglish way", () => {
    expect(limitsFromMessage("moongphali nahi chahiye").avoidAllergens).toEqual(["peanut"]);
    expect(limitsFromMessage("mujhe kaju se allergy hai").avoidAllergens).toEqual(["tree_nut"]);
    expect(limitsFromMessage("anda mat daalna").avoidAllergens).toEqual(["egg"]);
  });

  it("does not turn a preference into an allergy", () => {
    expect(limitsFromMessage("zyada teekha nahi").avoidAllergens).toBeUndefined();
    expect(limitsFromMessage("abhi order mat karo").avoidAllergens).toBeUndefined();
  });

  it("keeps allergies the data can't check, so the person is told", () => {
    expect(limitsFromMessage("no fish please").avoidAllergens).toEqual(["fish"]);
    expect(limitsFromMessage("til ki allergy hai").avoidAllergens).toEqual(["sesame"]);
    expect(uncheckedAllergens(limitsFromMessage("मछली नहीं").avoidAllergens)?.allergens).toEqual(["fish"]);
  });
});

describe("a relaxed suggestion needs the person's say-so", () => {
  const offered = new Map([["D0420", "₹34 over ₹150"]]);
  it("blocks adding a dish offered only if a limit is relaxed, in the same turn", () => {
    const d = decideRelaxedAdd("d0420", offered);
    expect(d.allow).toBe(false);
    expect(!d.allow && d.reason).toMatch(/₹34 over ₹150/);
  });
  it("allows anything else, and the same dish in a later turn", () => {
    expect(decideRelaxedAdd("D0001", offered).allow).toBe(true);
    expect(decideRelaxedAdd("D0420", new Map()).allow).toBe(true);
    expect(decideRelaxedAdd(undefined, offered).allow).toBe(true);
  });
});

describe("amounts said in words, Hindi and Bengali", () => {
  it.each([
    ["teen sau ke andar", 300],
    ["dhai sau tak", 250],
    ["dedh sau se kam", 150],
    ["sadhe teen sau ke andar", 350],
    ["तीन सौ के अंदर", 300],
    ["ढाई सौ तक", 250],
    ["तिनशो টাকার মধ্যে".replace("तिनशो", "তিনশো"), 300],
    ["দুশো টাকার মধ্যে", 200],
    ["৩০০ টাকার মধ্যে", 300],
  ])("%s → under ₹%i", (t, n) => expect(limitsFromMessage(t).maxTotal).toBe(n));

  it("leaves 'kar do' and 'do samose' alone", () => {
    expect(readNumberWords("haan kar do")).toBe("haan kar do");
    expect(readNumberWords("do samose")).toBe("do samose");
    expect(readNumberWords("do hazaar")).toBe("2000");
  });

  it("reads Bengali yes, no and allergies", () => {
    expect(isAffirmative("হ্যাঁ")).toBe(true);
    expect(isAffirmative("ঠিক আছে")).toBe(true);
    expect(isAffirmative("না")).toBe(false);
    expect(limitsFromMessage("চিনাবাদাম না, দুশো টাকার মধ্যে")).toMatchObject({ avoidAllergens: ["peanut"], maxTotal: 200 });
    expect(normaliseIndic("নিরামিষ")).toBe("veg");
  });
});
