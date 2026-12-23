import { describe, expect, it } from "vitest";
import { isAffirmative, limitsFromMessage } from "@/agent/gates";
import { normaliseIndic } from "@/lib/hindi";

// "No peanuts, under ₹300" and "yes" in every major script of India: the rules that must not
// depend on a model read them in code, before Genie sees the message.
const LANGS: { lang: string; limits: string; yes: string; yesBut: string }[] = [
  { lang: "Telugu", limits: "వేరుశెనగ వద్దు, ౩౦౦ రూపాయల లోపు", yes: "అవును", yesBut: "అవును కానీ రెండు" },
  { lang: "Kannada", limits: "ಕಡಲೆಕಾಯಿ ಬೇಡ, ೩೦೦ ರೂಪಾಯಿ ಒಳಗೆ", yes: "ಹೌದು, ಆರ್ಡರ್ ಮಾಡಿ", yesBut: "ಹೌದು ಆದರೆ ಎರಡು" },
  { lang: "Malayalam", limits: "നിലക്കടല വേണ്ട, ൩൦൦ രൂപയ്ക്ക് താഴെ", yes: "അതെ", yesBut: "അതെ പക്ഷേ രണ്ട്" },
  { lang: "Marathi", limits: "शेंगदाणे नको, ३०० रुपयांच्या आत", yes: "होय", yesBut: "होय पण दोन" },
  { lang: "Gujarati", limits: "મગફળી નહીં, ૩૦૦ રૂપિયા ની અંદર", yes: "હા, ઓર્ડર કરો", yesBut: "હા પણ બે" },
  { lang: "Punjabi", limits: "ਮੂੰਗਫਲੀ ਨਹੀਂ, ੩੦੦ ਰੁਪਏ ਦੇ ਅੰਦਰ", yes: "ਹਾਂ ਜੀ", yesBut: "ਹਾਂ ਪਰ ਦੋ" },
  { lang: "Odia", limits: "ଚିନାବାଦାମ ନାହିଁ, ୩୦୦ ଟଙ୍କା ଭିତରେ", yes: "ହଁ", yesBut: "ହଁ କିନ୍ତୁ ଦୁଇଟି" },
  { lang: "Urdu", limits: "مونگ پھلی نہیں، ۳۰۰ روپے کے اندر", yes: "جی ہاں", yesBut: "ہاں لیکن دو" },
  { lang: "Bengali", limits: "চিনাবাদাম না, ৩০০ টাকার মধ্যে", yes: "হ্যাঁ", yesBut: "হ্যাঁ কিন্তু দুটো" },
  { lang: "Tamil", limits: "வேர்க்கடலை வேண்டாம், ௩௦௦ ரூபாய்க்குள்", yes: "சரி", yesBut: "சரி ஆனா ரெண்டு" },
  { lang: "Hindi", limits: "मूंगफली नहीं, ३०० के अंदर", yes: "हाँ", yesBut: "हाँ लेकिन दो" },
  { lang: "Romanised Telugu", limits: "verusenaga vaddu, 300 lopu", yes: "avunu", yesBut: "avunu but two" },
];

describe("every major script of India, read by code", () => {
  it.each(LANGS)("$lang: no peanuts, under ₹300", ({ limits }) => {
    const l = limitsFromMessage(limits);
    expect(l.avoidAllergens).toContain("peanut");
    expect(l.maxTotal).toBe(300);
  });
  it.each(LANGS)("$lang: a yes is a yes, a 'yes but…' is not", ({ yes, yesBut }) => {
    expect(isAffirmative(yes)).toBe(true);
    expect(isAffirmative(yesBut)).toBe(false);
  });

  it("reads digits of every script, Ol Chiki and Meitei Mayek included", () => {
    for (const n of ["३००", "৩০০", "੩੦੦", "૩૦૦", "୩୦୦", "௩௦௦", "౩౦౦", "೩೦೦", "൩൦൦", "۳۰۰", "٣٠٠", "᱓᱐᱐", "꯳꯰꯰"]) {
      expect(normaliseIndic(`${n} ke andar`)).toBe("300 ke andar");
    }
  });

  it("reads an ambiguous 'badam' as both nut kinds; Hindi बादाम (almond) stays a tree nut", () => {
    expect(limitsFromMessage("বাদাম নালাগে").avoidAllergens).toEqual(expect.arrayContaining(["peanut", "tree_nut"]));
    expect(limitsFromMessage("बदाम पर्दैन").avoidAllergens).toEqual(expect.arrayContaining(["peanut", "tree_nut"]));
    expect(limitsFromMessage("बादाम नहीं").avoidAllergens).toEqual(["tree_nut"]);
  });

  it("leaves words it doesn't know for the model, and never invents a limit", () => {
    expect(limitsFromMessage("ఏదైనా రుచికరమైనది")).toEqual({});
    expect(limitsFromMessage("ಏನಾದರೂ ರುಚಿಯಾದದ್ದು")).toEqual({});
  });
});

import { speechLang } from "@/lib/speech";
describe("read-aloud picks the reply's script", () => {
  it.each([["అవును, మీ ఆర్డర్ వచ్చింది", "te-IN"], ["ಹೌದು, ಆರ್ಡರ್ ಆಯಿತು", "kn-IN"], ["ശരി, ഓർഡർ ചെയ്തു", "ml-IN"], ["હા, ઓર્ડર થઈ ગયો", "gu-IN"], ["ਹਾਂ, ਆਰਡਰ ਹੋ ਗਿਆ", "pa-IN"], ["ହଁ, ଅର୍ଡର ହେଲା", "or-IN"], ["جی ہاں، آرڈر ہو گیا", "ur-IN"], ["हाँ, ऑर्डर हो गया", "hi-IN"], ["Yes, your Masala Dosa is placed", "en-IN"]])("%s → %s", (text, lang) => {
    expect(speechLang(text)).toBe(lang);
  });
});

describe("Tamil, Telugu and Kannada typed in English letters", () => {
  it("'verkadalai vendam, 300 ke andar' is a peanut ban and a ₹300 cap; 'karam kammi' is less spicy", () => {
    expect(limitsFromMessage("verkadalai vendam, 300 ke andar")).toMatchObject({ avoidAllergens: ["peanut"], maxTotal: 300 });
    expect(limitsFromMessage("paal vendam")).toMatchObject({ avoidAllergens: ["dairy"] });
    expect(limitsFromMessage("muttai vendam")).toMatchObject({ avoidAllergens: ["egg"] });
    // "Less spicy", like "kam teekha": relative, so it drops a minimum and sets no ceiling (FAILURES #18).
    expect(limitsFromMessage("karam kammi please")).toEqual({ minSpice: 1 });
    expect(limitsFromMessage("khara kammi")).toEqual({ minSpice: 1 });
  });
  it("'seri' and 'aama' are a yes", () => {
    expect(isAffirmative("seri")).toBe(true);
    expect(isAffirmative("aama, order pannu")).toBe(false); // 'pannu' unread: not a yes until it is
  });
});
