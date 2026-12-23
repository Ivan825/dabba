import { describe, expect, it } from "vitest";
import { HIDDEN, redactTokens, tokenRedactor } from "@/agent/redact";

const JWT = "eyJhbGciOiJFUzI1NiJ9.eyJjb25maXJtYXRpb25faWQiOiJjbmZfMSJ9.c2lnbmF0dXJlX2hlcmU";

describe("signed tokens never reach the reply", () => {
  it("replaces a JWT or an API token in a finished reply", () => {
    expect(redactTokens(`Your checkout is ${JWT}, verify it.`)).toBe(`Your checkout is ${HIDDEN}, verify it.`);
    expect(redactTokens("token twg_AbCdEf123456789")).toBe(`token ${HIDDEN}`);
    expect(redactTokens("Kadai Paneer, ₹272, eyes on the eyeliner")).toBe("Kadai Paneer, ₹272, eyes on the eyeliner");
  });

  it("catches a token split across streamed chunks, and passes ordinary text through", () => {
    const text = `Preview ready. Signed: ${JWT}. Say yes to place it.`;
    for (const size of [1, 3, 7, 20]) {
      const r = tokenRedactor();
      let out = "";
      for (let i = 0; i < text.length; i += size) out += r.push(text.slice(i, i + size));
      out += r.end();
      expect(out).toBe(`Preview ready. Signed: ${HIDDEN}. Say yes to place it.`);
    }
    const r = tokenRedactor();
    expect(r.push("Every") + r.push(" dish") + r.end()).toBe("Every dish");
  });
});
