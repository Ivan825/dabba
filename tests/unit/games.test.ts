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
      let s = newDash();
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
  it("jumping with the door in front of you boards and speeds the next train up; early or late costs a life", () => {
    let s = newLocal();
    while (Math.abs(doorCentre(s) - LOCAL.PLAYER_X) > 5) s = stepLocal(s, 1 / 120);
    const before = s.speed;
    s = jumpLocal(s);
    expect(s).toMatchObject({ caught: 1, lives: 3, last: "caught" });
    expect(s.speed).toBeGreaterThan(before);
    s = jumpLocal(s); // the door is nowhere near
    expect(s).toMatchObject({ caught: 1, lives: 2, last: "missed" });
    for (let i = 0; i < 2000 && s.lives === 2; i++) s = stepLocal(s, 1 / 60); // let a train leave without you
    expect(s.lives).toBe(1);
  });
});
