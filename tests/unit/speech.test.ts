import { describe, expect, it } from "vitest";
import { forSpeech, speechLang } from "@/lib/speech";

describe("read-aloud never speaks the address", () => {
  it("replaces the saved address and drops markdown", () => {
    expect(forSpeech("Placed! **Kadai Paneer** is on its way to Koramangala, Bengaluru in 30 min.", "Koramangala, Bengaluru")).toBe(
      "Placed! Kadai Paneer is on its way to your saved address in 30 min.",
    );
  });
  it("drops a full street address with a pincode even if it isn't the saved one", () => {
    expect(forSpeech("Delivering to 12, 4th Cross, HSR Layout, Bengaluru 560102. ETA 25 min.", "Koramangala, Bengaluru")).toBe("Delivering to your saved address. ETA 25 min.");
  });
  it("leaves replies without an address alone", () => {
    expect(forSpeech("Two options under ₹300: Veg Biryani and Paneer Tikka.", "Koramangala, Bengaluru")).toBe("Two options under ₹300: Veg Biryani and Paneer Tikka.");
  });
});

describe("speech in the reply's language", () => {
  it.each([
    ["हाँ, आपका ऑर्डर तैयार है", "hi-IN"],
    ["আপনার অর্ডার তৈরি", "bn-IN"],
    ["உங்கள் ஆர்டர் தயார்", "ta-IN"],
    ["Haan, Kadai Paneer ₹272 mein hai", "en-IN"],
    ["Your order: Kadai Paneer (कड़ाही पनीर)", "en-IN"],
    ["आपका Kadai Paneer तैयार है, ₹272 में", "hi-IN"],
    ["Okay ₹", "en-IN"],
  ])("%s → %s", (t, lang) => expect(speechLang(t)).toBe(lang));
});
