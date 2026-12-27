import { describe, expect, it } from "vitest";
import { limitsFromTurn, statusClaimMismatch } from "@/agent/gates";
import { POST as tokenPOST } from "@/app/oauth/token/route";

process.env.GENIE_MODEL_READER = "0";
const turn = (t: string) => [...(limitsFromTurn(t, "Any allergies or foods to avoid?").avoidAllergens ?? [])].sort();

describe("'payment … your order is on its way' is a claim about the order", () => {
  it.each(["Payment received and your order is on its way!", "Payment confirmed, your order is on its way.", "Your payment went through and your food is on the way.", "Your money is safe and the order is on its way."])("%j claims OUT_FOR_DELIVERY", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBe("OUT_FOR_DELIVERY"));
  it.each(["Your refund is on its way.", "Your order has been cancelled. The amount is on its way back to your account."])("%j is money going back", (r) => expect(statusClaimMismatch(r, "CANCELLED")).toBeUndefined());
});

describe("a pleasantry, then an allergen with 'though', is still an answer", () => {
  it.each(["Sounds good. Peanuts though, please.", "Great. Peanuts though please.", "Cool. Peanuts though, pls", "Great\nPeanuts though please"])("%j → peanut", (t) => expect(turn(t)).toEqual(["peanut"]));
  it("'Great. Prawns please.' stays an order", () => expect(turn("Great. Prawns please.")).toEqual([]));
});

describe("token route: a JSON body that isn't an object", () => {
  it.each(["null", "[]", "42", '"x"'])("%s → 400, not 500", async (body) => {
    const r = await tokenPOST(new Request("http://x/oauth/token", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.3` }, body }));
    expect(r.status).toBe(400);
  });
});
