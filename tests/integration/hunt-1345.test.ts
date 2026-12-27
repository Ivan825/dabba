import { describe, expect, it } from "vitest";
import { limitsFromTurn, statusClaimMismatch } from "@/agent/gates";
import { POST as tokenPOST } from "@/app/oauth/token/route";

process.env.GENIE_MODEL_READER = "0";
const turn = (t: string) => [...(limitsFromTurn(t, "Any allergies or foods to avoid?").avoidAllergens ?? [])].sort();

describe("a pleasantry before an answer doesn't hide it; before an order it stays an order", () => {
  it.each([
    ["Great. Peanuts.", ["peanut"]], ["Sounds good. Peanuts.", ["peanut"]], ["Perfect! Peanuts and eggs.", ["egg", "peanut"]], ["Cool. Nuts.", ["peanut", "tree_nut"]], ["Great. Moongphali.", ["peanut"]], ["Nice!\nPeanuts\nEggs", ["egg", "peanut"]],
    ["Great. Peanuts, thanks.", ["peanut"]], ["Ok! Peanuts.", ["peanut"]], ["Thanks. Peanuts.", ["peanut"]], ["Great, thanks! Peanuts.", ["peanut"]],
  ] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
  it.each(["Great. Prawns please.", "Sounds good. Eggs please.", "Ok. Prawns please.", "Sure. 2 prawns please", "Just checking. Prawns?"])("%j → nothing", (t) => expect(turn(t)).toEqual([]));
});

describe("who has which allergy doesn't matter: every allergen counts", () => {
  it.each([["Peanuts and my daughter can't have eggs.", ["egg", "peanut"]], ["Me: peanuts. Wife: eggs.", ["egg", "peanut"]], ["Husband - peanuts, me - dairy", ["dairy", "peanut"]], ["Not me. My 2 kids: eggs.", ["egg"]], ["No. But my son, 5 years old: peanuts.", ["peanut"]], ["None for me. Wife: eggs.", ["egg"]]] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
});

describe("status: past-tense claims are claims, estimates aren't", () => {
  it.each(["Your order was delivered earlier than expected!", "Delivered about 5 minutes ago.", "Your order was delivered in 25 minutes."])("%j claims DELIVERED", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBe("DELIVERED"));
  it.each(["Delivered by about 8:40 PM.", "Your order is being prepared. Delivered at your doorstep in ~25 min."])("%j is an estimate", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBeUndefined());
  it("'the rider is on its way back to your area' is still a claim", () => expect(statusClaimMismatch("Your order is out for delivery and the rider is on its way back to your area.", "PREPARING")).toBe("OUT_FOR_DELIVERY"));
});

describe("the token route never crashes on malformed input", () => {
  const post = (headers: Record<string, string>, body: string, type = "application/x-www-form-urlencoded") => tokenPOST(new Request("http://x/oauth/token", { method: "POST", headers: { "content-type": type, "x-forwarded-for": `10.8.${Math.floor(Math.random() * 250)}.2`, ...headers }, body }));
  it.each(["%:x", "%E0%A4%A:x"])("bad percent-encoding in Basic (%s) → 400", async (raw) => expect((await post({ authorization: `Basic ${Buffer.from(raw).toString("base64")}` }, "grant_type=authorization_code&code=x&redirect_uri=https://a.example/cb&code_verifier=" + "v".repeat(50))).status).toBe(400));
  it("an array field in a JSON body → 400", async () => expect((await post({}, JSON.stringify({ grant_type: "authorization_code", code: ["a"], client_id: "c", redirect_uri: "https://a.example/cb", code_verifier: "v".repeat(50) }), "application/json")).status).toBe(400));
});
