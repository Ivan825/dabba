import { describe, expect, it } from "vitest";
import { quickReplies } from "@/lib/quick-replies";

describe("tap-to-answer chips for Genie's questions", () => {
  it("offers each listed choice", () => {
    const reply = "Happy to help you find dinner under ₹300! What are you in the mood for?\n- North Indian (paneer, dal, roti)\n- Veg biryani\n- Chinese (noodles, fried rice)\n\nWhich one sounds good?";
    expect(quickReplies(reply)).toEqual(["North Indian", "Veg biryani", "Chinese"]);
  });

  it("shortens long choices instead of dropping them (a real reply)", () => {
    const reply = "Happy to help with dinner, Asha! What are you in the mood for?\n- Your usual Kadai Paneer from Tadka Cafe 73\n- Something light, like chaat or street food\n- North or South Indian meals\n\nWhich sounds good?";
    expect(quickReplies(reply)).toEqual(["Your usual Kadai Paneer from Tadka Cafe 73", "Something light", "North or South Indian meals"]);
  });

  it("offers the alternatives named in the question", () => {
    expect(quickReplies("Both are veg and peanut-free. Would you like the Masala Dosa or the Idli Sambar?")).toEqual(["Masala Dosa", "Idli Sambar"]);
    expect(quickReplies("Should I go with paneer, dal makhani or chole?")).toEqual(["paneer", "dal makhani", "chole"]);
  });

  it("offers Yes / No for a plain yes-or-no question", () => {
    expect(quickReplies("Nothing veg is under ₹150 here. Want me to look for a pulao under ₹200 instead?")).toEqual(["Yes", "No"]);
    expect(quickReplies("Shall I place it?")).toEqual(["Yes", "No"]);
  });

  it("offers nothing when the reply isn't a question, or the question is open", () => {
    expect(quickReplies("Your order is placed. It arrives in about 30 minutes.")).toEqual([]);
    expect(quickReplies("What would you like for dinner?")).toEqual([]);
    expect(quickReplies("Would you like something else or anything more?")).toEqual(["Yes", "No"]);
  });
});
