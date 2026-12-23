/**
 * The rules of the dabbawala minigames, kept apart from drawing so they can be tested.
 * Units are canvas pixels and seconds. Everything random takes an rng, so tests are deterministic.
 */

// ─── Dabba Dash: an endless run through Mumbai (scooties, kaali-peeli cabs, overhead wires) ───

export const DASH = { W: 720, H: 250, GROUND: 220, X: 70, PW: 28, STAND: 52, DUCK: 30, GRAVITY: 2300, JUMP: 780, WIRE_CLEAR: 40 } as const;

/** `look` picks a colour or variant for drawing; it never changes the rules. */
export type Obstacle = { kind: "scooty" | "taxi" | "wire"; x: number; w: number; h: number; look?: number };
export type DashState = { y: number; vy: number; ducking: boolean; speed: number; dist: number; obstacles: Obstacle[]; nextGap: number; over: boolean };

/** A fresh run; where the first obstacle comes is random too. */
export const newDash = (rng: () => number = Math.random): DashState => ({ y: 0, vy: 0, ducking: false, speed: DASH_START_SPEED, dist: 0, obstacles: [], nextGap: 260 + rng() * 420, over: false });

// Like the classic offline runner: start steady, speed up a little every second up to a cap,
// and only bring in the harder obstacles (wires, scooties parked in pairs) once you're quick.
export const DASH_START_SPEED = 340;
export const DASH_MAX_SPEED = 820;
export const DASH_ACCEL = 9; // px/s per second
const WIRES_FROM = 430;
const PAIRS_FROM = 480;

const SIZES: Record<Obstacle["kind"], { w: number; h: number }> = {
  scooty: { w: 40, h: 30 }, // a parked scooty
  taxi: { w: 78, h: 36 }, // a kaali-peeli cab
  wire: { w: 36, h: DASH.GROUND - DASH.WIRE_CLEAR }, // cables sagging to just above a ducking head
};

/** The player's box: y is height above the ground (0 = standing on it). */
export function playerBox(s: DashState) {
  const h = s.ducking && s.y === 0 ? DASH.DUCK : DASH.STAND;
  const bottom = DASH.GROUND - s.y;
  return { x: DASH.X, w: DASH.PW, top: bottom - h, bottom };
}

export function obstacleBox(o: Obstacle) {
  return o.kind === "wire" ? { x: o.x, w: o.w, top: 0, bottom: o.h } : { x: o.x, w: o.w, top: DASH.GROUND - o.h, bottom: DASH.GROUND };
}

/** Overlap with a few pixels of forgiveness, so near misses feel fair. */
export function hits(s: DashState, o: Obstacle, slack = 4): boolean {
  const p = playerBox(s);
  const b = obstacleBox(o);
  return p.x + p.w - slack > b.x && p.x + slack < b.x + b.w && p.bottom - slack > b.top && p.top + slack < b.bottom;
}

export function stepDash(s: DashState, dt: number, input: { jump: boolean; duck: boolean }, rng: () => number = Math.random): DashState {
  if (s.over) return s;
  let { y, vy } = s;
  if (input.jump && y === 0) vy = DASH.JUMP;
  vy -= DASH.GRAVITY * dt * (input.duck && y > 0 ? 2.2 : 1); // ducking mid-air drops you faster
  y = Math.max(0, y + vy * dt);
  if (y === 0) vy = 0;
  const speed = Math.min(DASH_MAX_SPEED, s.speed + DASH_ACCEL * dt);
  const move = speed * dt;
  let obstacles = s.obstacles.map((o) => ({ ...o, x: o.x - move })).filter((o) => o.x + o.w > -10);
  let nextGap = s.nextGap - move;
  if (nextGap <= 0) {
    const r = rng();
    const look = Math.floor(rng() * 1000);
    let o: Obstacle;
    if (speed > WIRES_FROM && r < 0.25) o = { kind: "wire", x: DASH.W + 10, ...SIZES.wire, look };
    else if (speed > PAIRS_FROM && r < 0.42) o = { kind: "scooty", x: DASH.W + 10, w: SIZES.scooty.w * 2 + 4, h: SIZES.scooty.h, look }; // two parked side by side
    else if (r < 0.7) o = { kind: "scooty", x: DASH.W + 10, ...SIZES.scooty, look };
    else o = { kind: "taxi", x: DASH.W + 10, w: 66 + Math.floor(rng() * 30), h: SIZES.taxi.h, look }; // cabs of different lengths
    obstacles = [...obstacles, o];
    // Gaps scale with speed so every pattern stays clearable.
    nextGap = speed * (0.95 + rng() * 0.8) + 80;
  }
  const next: DashState = { y, vy, ducking: input.duck, speed, dist: s.dist + move, obstacles, nextGap, over: false };
  next.over = obstacles.some((o) => hits(next, o));
  return next;
}

export const dashScore = (s: DashState) => Math.floor(s.dist / 10);

// ─── Tiffin Sort: route each tiffin to its station by its code ─────────────

export const STATIONS = [
  { name: "Churchgate", code: "C", color: "#cc3620" },
  { name: "Dadar", code: "D", color: "#2f6fbf" },
  { name: "Andheri", code: "A", color: "#2fbf71" },
] as const;

export type Tiffin = { id: number; station: number; x: number };
export type SortState = { tiffins: Tiffin[]; nextId: number; spawnIn: number; speed: number; score: number; lives: number; over: boolean; last?: "right" | "wrong" | "dropped" };
export const SORT_END = 600;

export const newSort = (): SortState => ({ tiffins: [], nextId: 1, spawnIn: 0, speed: 70, score: 0, lives: 3, over: false });

export function stepSort(s: SortState, dt: number, rng: () => number = Math.random): SortState {
  if (s.over) return s;
  let lives = s.lives;
  let last = s.last;
  const moved = s.tiffins.map((t) => ({ ...t, x: t.x + s.speed * dt }));
  const kept = moved.filter((t) => t.x < SORT_END);
  if (kept.length < moved.length) {
    lives -= moved.length - kept.length; // fell off the end of the belt
    last = "dropped";
  }
  let { spawnIn, nextId } = s;
  spawnIn -= dt;
  if (spawnIn <= 0) {
    kept.push({ id: nextId++, station: Math.floor(rng() * STATIONS.length), x: 0 });
    spawnIn = Math.max(0.7, 2.2 - s.score * 0.06);
  }
  return { ...s, tiffins: kept, nextId, spawnIn, lives, last, over: lives <= 0 };
}

/** Route the tiffin furthest along the belt to a station. */
export function routeSort(s: SortState, station: number): SortState {
  if (s.over || !s.tiffins.length) return s;
  const front = s.tiffins.reduce((a, b) => (b.x > a.x ? b : a));
  const rest = s.tiffins.filter((t) => t.id !== front.id);
  if (front.station === station) return { ...s, tiffins: rest, score: s.score + 1, speed: Math.min(220, s.speed + 4), last: "right" };
  const lives = s.lives - 1;
  return { ...s, tiffins: rest, lives, last: "wrong", over: lives <= 0 };
}

// ─── Catch the Local: board through the open door ─────────────────────────

/** doorAt: where the open door is along this train; wait: seconds before it pulls in. Both random per train. */
export type LocalState = { trainX: number; speed: number; doorW: number; doorAt: number; wait: number; caught: number; lives: number; over: boolean; last?: "caught" | "missed" };
export const LOCAL = { W: 720, PLAYER_X: 360, TRAIN_W: 900 } as const;

/** The next train: the door somewhere along it, a short random wait, and a little speed wobble. */
function nextTrain(s: Omit<LocalState, "trainX" | "doorAt" | "wait">, rng: () => number): LocalState {
  return { ...s, trainX: -LOCAL.TRAIN_W, doorAt: 140 + rng() * (LOCAL.TRAIN_W - 280), wait: 0.3 + rng() * 1.3, speed: s.speed * (0.92 + rng() * 0.16) };
}

export const newLocal = (rng: () => number = Math.random): LocalState => nextTrain({ speed: 240, doorW: 64, caught: 0, lives: 3, over: false }, rng);

/** Where the door's centre is on screen. */
export const doorCentre = (s: LocalState) => s.trainX + s.doorAt;

export function stepLocal(s: LocalState, dt: number, rng: () => number = Math.random): LocalState {
  if (s.over) return s;
  if (s.wait > 0) return { ...s, wait: s.wait - dt };
  const trainX = s.trainX + s.speed * dt;
  if (trainX > LOCAL.W) {
    // The train left without you.
    const lives = s.lives - 1;
    return { ...nextTrain({ ...s, lives }, rng), last: "missed", over: lives <= 0 };
  }
  return { ...s, trainX };
}

/** Jump: in if the door is in front of you, otherwise a miss. Nothing happens while no train is in. */
export function jumpLocal(s: LocalState, rng: () => number = Math.random): LocalState {
  if (s.over || s.wait > 0 || s.trainX + LOCAL.TRAIN_W < 0) return s;
  const off = Math.abs(doorCentre(s) - LOCAL.PLAYER_X);
  if (off <= s.doorW / 2) {
    return { ...nextTrain({ ...s, speed: Math.min(620, s.speed + 28), doorW: Math.max(34, s.doorW - 2), caught: s.caught + 1 }, rng), last: "caught" };
  }
  const lives = s.lives - 1;
  return { ...nextTrain({ ...s, lives }, rng), last: "missed", over: lives <= 0 };
}
