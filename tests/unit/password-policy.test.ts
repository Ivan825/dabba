import { describe, expect, it } from "vitest";
import { weakPassword } from "@/lib/password-policy";

describe("signup refuses passwords anyone would guess first", () => {
  it.each(["password123", "12345678", "India@123", "qwerty123", "aaaaaaaa", "1234567890x", "priya2026!"])("%s", (p) => {
    expect(weakPassword(p, "priya2026@example.com")).not.toBeNull();
  });
  it("accepts an ordinary long, uncommon password", () => {
    expect(weakPassword("masala-dosa-at-midnight", "priya@example.com")).toBeNull();
  });
});
