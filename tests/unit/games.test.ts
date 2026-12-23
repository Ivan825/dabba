import { describe, expect, it } from "vitest";
import { DASH, LOCAL, STATIONS, doorCentre, hits, jumpLocal, newDash, newLocal, newSort, routeSort, stepDash, stepLocal, stepSort, type DashState } from "@/lib/games";

/** A seeded random number generator, so every run of a test sees the same obstacles. */
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

/** A careful player: jump when a ground obstacle is close, duck when a wire is. */
function bot(s: DashState) {
  const near = s.obstacles.filter((o) => o.x > DASH.X - 30 && o.x < DASH.X + 40 + s.speed * 0.12);
  return { jump: near.some((o) => o.kind !== "wire") && !near.some((o) => o.kind === "wire"), duck: near.some((o) => o.kind === "wire") };
}

describe("Dabba Dash", () => {
  it("a scooty is cleared by jumping, a wire by ducking, and running into either ends the run", () => {
    const scooty = { kind: "scooty" as const, x: DASH.X, w: 40, h: 30 };
    const wire = { kind: "wire" as const, x: DASH.X, w: 16, h: DASH.GROUND - DASH.WIRE_CLEAR };
    expect(hits({ ...newDash(), y: 0 }, scooty)).toBe(true);
    expect(hits({ ...newDash(), y: 60 }, scooty)).toBe(false);
    expect(hits({ ...newDash(), ducking: false }, wire)).toBe(true);
    expect(hits({ ...newDash(), ducking: true }, wire)).toBe(false);
    expect(hits({ ...newDash(), y: 60 }, wire)).toBe(true); // jumping into the wires doesn't help
  });

  it("is always clearable: a careful player survives 90 seconds on every one of 30 seeds, up to top speed", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const rng = seeded(seed);
      let s = newDash(rng);
      let kinds = new Set<string>();
      for (let t = 0; t < 90 && !s.over; t += 1 / 60) {
        s = stepDash(s, 1 / 60, bot(s), rng);
        s.obstacles.forEach((o) => kinds.add(o.kind));
      }
      expect(s.over, `seed ${seed} crashed at ${Math.round(s.dist)}px`).toBe(false);
      expect(kinds).toEqual(new Set(["scooty", "taxi", "wire"]));
      kinds = new Set();
    }
  });

  it("speeds up steadily like the classic runner, and each run starts differently", () => {
    let s = { ...newDash(seeded(1)), nextGap: 1e9 }; // an empty road, to measure the speed alone
    const start = s.speed;
    for (let i = 0; i < 600; i++) s = stepDash(s, 1 / 60, { jump: false, duck: false });
    expect(s.speed).toBeCloseTo(start + 90, 0);
    expect(newDash(seeded(1)).nextGap).not.toBe(newDash(seeded(2)).nextGap);
  });

  it("brings in wires and scooty pairs only once you're fast, and cabs of different lengths", () => {
    const rng = seeded(5);
    let s = newDash(rng);
    const seen: { kind: string; w: number; speed: number }[] = [];
    for (let t = 0; t < 90 && !s.over; t += 1 / 60) {
      const before = s.obstacles.length;
      s = stepDash(s, 1 / 60, bot(s), rng);
      if (s.obstacles.length > before) seen.push({ ...s.obstacles[s.obstacles.length - 1], speed: s.speed });
    }
    expect(seen.filter((o) => o.kind === "wire").every((o) => o.speed > 430)).toBe(true);
    expect(seen.filter((o) => o.kind === "scooty" && o.w > 60).every((o) => o.speed > 480)).toBe(true);
    expect(seen.some((o) => o.kind === "scooty" && o.w > 60)).toBe(true);
    expect(new Set(seen.filter((o) => o.kind === "taxi").map((o) => o.w)).size).toBeGreaterThan(3);
  });

  it("a player who does nothing crashes into the first obstacle", () => {
    const rng = seeded(7);
    let s = newDash();
    for (let t = 0; t < 10 && !s.over; t += 1 / 60) s = stepDash(s, 1 / 60, { jump: false, duck: false }, rng);
    expect(s.over).toBe(true);
  });
});

describe("Tiffin Sort", () => {
  it("routing the front tiffin to its station scores; the wrong station or the end of the belt costs a life", () => {
    let s = stepSort(newSort(), 0.01, () => 0); // spawns a Churchgate tiffin
    expect(s.tiffins[0].station).toBe(0);
    s = routeSort(s, 0);
    expect(s).toMatchObject({ score: 1, lives: 3, last: "right" });
    s = stepSort({ ...s, spawnIn: 0 }, 0.01, () => 0.99); // an Andheri tiffin
    s = routeSort(s, 0);
    expect(s).toMatchObject({ score: 1, lives: 2, last: "wrong" });
    s = stepSort({ ...s, spawnIn: 0 }, 0.01, () => 0.5);
    for (let i = 0; i < 20 && !s.over; i++) s = stepSort({ ...s, spawnIn: 99 }, 1);
    expect(s.lives).toBe(1);
    expect(STATIONS.map((x) => x.code)).toEqual(["C", "D", "A"]);
  });
});

describe("Catch the Local", () => {
  it("jumping with the door in front of you boards and speeds the next train up; early costs a life; jumping with no train in does nothing", () => {
    const rng = seeded(3);
    let s = newLocal(rng);
    expect(jumpLocal(s, rng)).toBe(s); // no train in yet
    while (Math.abs(doorCentre(s) - LOCAL.PLAYER_X) > 5) s = stepLocal(s, 1 / 120, rng);
    const before = s.speed;
    s = jumpLocal(s, rng);
    expect(s).toMatchObject({ caught: 1, lives: 3, last: "caught" });
    expect(s.speed).toBeGreaterThan(before * 0.9);
    // the next train: jump as soon as it is in, long before its door arrives
    while (s.wait > 0 || s.trainX + LOCAL.TRAIN_W < 10) s = stepLocal(s, 1 / 120, rng);
    if (Math.abs(doorCentre(s) - LOCAL.PLAYER_X) > s.doorW) {
      s = jumpLocal(s, rng);
      expect(s).toMatchObject({ caught: 1, lives: 2, last: "missed" });
    }
  });

  it("the door is somewhere different on every train, and trains arrive after different waits", () => {
    const rng = seeded(11);
    const doors = new Set<number>();
    const waits = new Set<number>();
    let s = newLocal(rng);
    for (let i = 0; i < 12; i++) {
      doors.add(Math.round(s.doorAt));
      waits.add(Math.round(s.wait * 10));
      while (Math.abs(doorCentre(s) - LOCAL.PLAYER_X) > 5) s = stepLocal(s, 1 / 240, rng);
      s = jumpLocal(s, rng);
    }
    expect(s.caught).toBe(12);
    expect(doors.size).toBeGreaterThan(8);
    expect(waits.size).toBeGreaterThan(4);
    for (const d of doors) expect(d).toBeGreaterThanOrEqual(140);
  });
});
