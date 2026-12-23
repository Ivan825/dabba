import { describe, expect, it } from "vitest";
import { timeLeft } from "@/lib/countdown";

describe("preview countdown", () => {
  const at = (s: number) => new Date(Date.UTC(2026, 11, 23, 10, 0, 0) + s * 1000).toISOString();
  const now = Date.UTC(2026, 11, 23, 10, 0, 0);
  it("counts down in minutes and seconds, urgent in the last minute, expired at zero", () => {
    expect(timeLeft(at(600), now)).toEqual({ expired: false, label: "10:00", urgent: false });
    expect(timeLeft(at(65), now)).toEqual({ expired: false, label: "1:05", urgent: false });
    expect(timeLeft(at(59.2), now)).toEqual({ expired: false, label: "1:00", urgent: true });
    expect(timeLeft(at(0), now).expired).toBe(true);
    expect(timeLeft(at(-30), now)).toEqual({ expired: true, label: "0:00", urgent: true });
    expect(timeLeft("not a date", now).expired).toBe(true);
  });
});
