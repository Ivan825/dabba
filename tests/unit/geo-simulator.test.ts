import { describe, expect, it } from "vitest";
import { CITIES, LOCALITIES, defaultAddress, etaMinutes, haversineKm, normaliseCity, travelMinutes } from "@/lib/geo";
import { CANCELLABLE, minutesRemaining, plannedOffsets, statusAt, timeline } from "@/lib/commerce/simulator";

describe("geography and ETA", () => {
  it("measures known distances", () => {
    // Koramangala to Indiranagar is roughly 5 km as the crow flies.
    const km = haversineKm(LOCALITIES.Bengaluru[1], LOCALITIES.Bengaluru[2]);
    expect(km).toBeGreaterThan(4.5);
    expect(km).toBeLessThan(5.5);
    expect(haversineKm(LOCALITIES.Pune[0], LOCALITIES.Pune[0])).toBe(0);
  });

  it("ETA is prep time plus distance-based travel", () => {
    const a = LOCALITIES.Mumbai[0];
    const b = LOCALITIES.Mumbai[2];
    expect(etaMinutes(15, a, b)).toBe(15 + travelMinutes(a, b));
    expect(travelMinutes(a, a)).toBe(4); // handover only
    expect(travelMinutes(a, b)).toBeGreaterThan(travelMinutes(a, a));
  });

  it("travel time grows with distance", () => {
    const base = { lat: 12.97, lng: 77.59 };
    const near = { lat: 12.98, lng: 77.59 };
    const far = { lat: 13.07, lng: 77.59 };
    expect(travelMinutes(base, far)).toBeGreaterThan(travelMinutes(base, near));
  });

  it("knows every dataset city and common aliases", () => {
    expect(CITIES).toHaveLength(6);
    expect(normaliseCity("bangalore")).toBe("Bengaluru");
    expect(normaliseCity("Bombay")).toBe("Mumbai");
    expect(normaliseCity("New Delhi")).toBe("Delhi");
    expect(normaliseCity("Kolkata")).toBeNull();
  });

  it("gives every city a default address", () => {
    for (const c of CITIES) {
      const a = defaultAddress(c);
      expect(a.city).toBe(c);
      expect(a.locality).toBe("City Centre");
    }
    expect(defaultAddress("Pune", "Kothrud").locality).toBe("Kothrud");
  });
});

describe("order simulator", () => {
  const placed = new Date("2026-12-22T12:00:00Z");
  const at = (min: number) => new Date(placed.getTime() + min * 60_000);

  it("walks PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED in real time", () => {
    // 20 min prep, 10 min travel: out at 22, delivered at 32.
    expect(plannedOffsets(20, 10)).toEqual({ PLACED: 0, ACCEPTED: 1, PREPARING: 2, OUT_FOR_DELIVERY: 22, DELIVERED: 32 });
    expect(statusAt(placed, 20, 10, 1, at(0))).toBe("PLACED");
    expect(statusAt(placed, 20, 10, 1, at(1.5))).toBe("ACCEPTED");
    expect(statusAt(placed, 20, 10, 1, at(10))).toBe("PREPARING");
    expect(statusAt(placed, 20, 10, 1, at(25))).toBe("OUT_FOR_DELIVERY");
    expect(statusAt(placed, 20, 10, 1, at(32))).toBe("DELIVERED");
    expect(statusAt(placed, 20, 10, 1, at(500))).toBe("DELIVERED");
  });

  it("compresses the timeline at higher speeds", () => {
    expect(statusAt(placed, 20, 10, 10, at(3.3))).toBe("DELIVERED");
    expect(statusAt(placed, 20, 10, 10, at(1))).toBe("PREPARING");
  });

  it("counts down minutes remaining", () => {
    expect(minutesRemaining(placed, 20, 10, 1, at(0))).toBe(32);
    expect(minutesRemaining(placed, 20, 10, 1, at(30))).toBe(2);
    expect(minutesRemaining(placed, 20, 10, 1, at(40))).toBe(0);
  });

  it("produces a timeline in order with reached flags", () => {
    const t = timeline(placed, 20, 10, 1, at(5));
    expect(t.map((s) => s.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
    expect(t.map((s) => s.reached)).toEqual([true, true, true, false, false]);
    for (let i = 1; i < t.length; i++) expect(t[i].at.getTime()).toBeGreaterThanOrEqual(t[i - 1].at.getTime());
  });

  it("allows cancelling only before the kitchen starts", () => {
    expect(CANCELLABLE).toEqual(["PLACED", "ACCEPTED"]);
  });
});
