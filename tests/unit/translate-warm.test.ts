import { describe, expect, it } from "vitest";
import { pageStrings } from "../../scripts/translate-warm";

describe("page text for pre-translation", () => {
  it("takes visible English and labels, not scripts, code, translate=no, numbers or the person's words", () => {
    const html = `<html><body><h1>Safe because of code</h1><p>A prompt can be argued with.<!-- --> It holds for Genie.</p>
      <code>src/lib/safety.ts</code><script>self.__next_f.push("Secret English")</script>
      <p translate="no">I asked for veg momos</p><span>₹272</span><input placeholder="Try: veg biryani under ₹300"/>
      <button aria-label="Copy this reply">Copy</button><p>हिन्दी पहले से</p></body></html>`;
    const s = pageStrings(html);
    expect(s).toEqual(expect.arrayContaining(["Safe because of code", "A prompt can be argued with.", "It holds for Genie.", "Try: veg biryani under ₹300", "Copy this reply", "Copy"]));
    for (const no of ["src/lib/safety.ts", "Secret English", "I asked for veg momos", "₹272", "हिन्दी पहले से"]) expect(s).not.toContain(no);
  });
});
