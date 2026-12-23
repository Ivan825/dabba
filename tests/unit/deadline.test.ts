import { describe, expect, it } from "vitest";
import { readDeadline } from "@/lib/deadline";

/** A Date at this IST time of day. */
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.UTC(2026, 11, 24, h, m) - 5.5 * 3600_000);
};
const mins = (text: string, now: string) => readDeadline(text, at(now))?.minutes;

describe("deadlines in words become minutes from now", () => {
  it("reads clock times with am/pm, 24-hour times, noon and midnight", () => {
    expect(mins("lunch that arrives by 1:30 pm", "12:00")).toBe(90);
    expect(mins("before 2pm please", "12:45")).toBe(75);
    expect(mins("need it by 13:30", "12:30")).toBe(60);
    expect(mins("by 9 tonight", "20:15")).toBe(45);
    expect(mins("by noon", "11:20")).toBe(40);
    expect(mins("till midnight", "23:10")).toBe(50);
    expect(mins("by 12 am", "23:30")).toBe(30);
    expect(readDeadline("arrive by 1:30 pm", at("12:00"))?.label).toBe("1:30 pm");
  });

  it("reads a bare hour as the next one round, but only with words about arriving", () => {
    expect(mins("dinner by 8", "19:30")).toBe(30);
    expect(mins("can it get here before 9", "20:00")).toBe(60);
    expect(mins("want it by 1", "12:10")).toBe(50);
    expect(readDeadline("paneer for 2 by 3 friends", at("19:00"))).toBeNull();
    expect(readDeadline("rated 4 by users", at("19:00"))).toBeNull();
    expect(readDeadline("delivered by 30 minutes", at("19:00"))).toBeNull(); // minutes are read elsewhere
  });

  it("reads Hinglish times and durations", () => {
    expect(mins("9 baje tak bhej do", "20:20")).toBe(40);
    expect(mins("8:30 baje se pehle", "19:45")).toBe(45);
    expect(mins("within an hour", "19:00")).toBe(60);
    expect(mins("in half an hour", "19:00")).toBe(30);
    expect(mins("in 1.5 hours", "19:00")).toBe(90);
    expect(mins("dedh ghante mein", "19:00")).toBe(90);
    expect(mins("ek ghante mein chahiye", "19:00")).toBe(60);
    expect(mins("aadha ghanta", "19:00")).toBe(30);
  });

  it("says a deadline has passed instead of inventing one tomorrow", () => {
    const d = readDeadline("lunch by 1 pm", at("19:30"));
    expect(d).toMatchObject({ passed: true, label: "1 pm" });
    expect(d?.minutes).toBeUndefined();
  });

  it("leaves messages with no deadline alone", () => {
    for (const t of ["paneer under 300", "spicy biryani", "2 dosa for 3 people", "order by rating", "within budget"]) expect(readDeadline(t, at("19:00"))).toBeNull();
  });
});
