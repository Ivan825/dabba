import { describe, expect, it } from "vitest";
import { connectionLostNotice, isNetworkFailure, OFFLINE_NOT_SENT } from "@/lib/connection";

describe("telling a dropped connection apart from Genie's own errors", () => {
  it.each([new TypeError("Failed to fetch"), new TypeError("Load failed"), new TypeError("NetworkError when attempting to fetch resource."), new TypeError("network connection was lost")])("%s is the network", (e) => expect(isNetworkFailure(e)).toBe(true));
  it("Stop is not a network failure", () => {
    const e = new Error("aborted");
    e.name = "AbortError";
    expect(isNetworkFailure(e)).toBe(false);
  });
  it.each([new Error("Genie is unavailable right now."), new TypeError("x is not a function"), "Failed to fetch", null])("%s is not", (e) => expect(isNetworkFailure(e)).toBe(false));
});

describe("what the person is told", () => {
  it("before anything arrived: nothing ran, the message is back", () => expect(connectionLostNotice(false)).toMatch(/nothing ran.*back in the box/i));
  it("mid-reply: what is shown already happened, nothing else ran", () => expect(connectionLostNotice(true)).toMatch(/shown above already happened; nothing else ran/i));
  it("offline: nothing was sent, the words are kept", () => expect(OFFLINE_NOT_SENT).toMatch(/nothing was sent.*still in the box/i));
});
