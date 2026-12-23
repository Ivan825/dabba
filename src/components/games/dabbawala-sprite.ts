/**
 * The dabbawala from the mascot, drawn small for the games: round face with big eyes and rosy
 * cheeks, white Gandhi topi with sunglasses pushed up on it, lime scarf, white kurta with the red
 * "T" badge, lime sneakers, and a three-tier steel tiffin carrier with a red lid.
 *
 * Feet at (x, feetY); about 28 px wide and 54 px tall standing (30 ducking), facing right.
 */
const INK = "#16120f";
const SKIN = "#c98b5e";
const WHITE = "#fffdf8";
const LIME = "#c6ff3d";
const STEEL = "#d9dee3";
const CHILLI = "#e8412c";
const HALDI = "#ffc83d";

export type Pose = "stand" | "run" | "jump" | "duck" | "crash";

function line(ctx: CanvasRenderingContext2D, pts: [number, number][], width: number, color: string) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const [px, py] of pts.slice(1)) ctx.lineTo(px, py);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

/** A limb in the mascot's style: an ink outline with a white (or skin) core. */
function limb(ctx: CanvasRenderingContext2D, pts: [number, number][], fill = WHITE, w = 5.5) {
  line(ctx, pts, w + 2.6, INK);
  line(ctx, pts, w, fill);
}

function shoe(ctx: CanvasRenderingContext2D, x: number, y: number, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.beginPath();
  ctx.roundRect(-3, -4, 10, 5, 2.5);
  ctx.fillStyle = LIME;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

function tiffin(ctx: CanvasRenderingContext2D, x: number, y: number, tilt = 0, popped = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK;
  // handle
  ctx.beginPath();
  ctx.arc(5, -1 - popped, 4, Math.PI, 0);
  ctx.stroke();
  // red lid (pops off in a crash)
  ctx.beginPath();
  ctx.roundRect(-0.5, -1.5 - popped, 11, 3, 1.5);
  ctx.fillStyle = CHILLI;
  ctx.fill();
  ctx.stroke();
  // three steel tiers with coloured labels
  [HALDI, LIME, CHILLI].forEach((label, i) => {
    ctx.beginPath();
    ctx.roundRect(0, 1.5 + i * 4.2, 10, 4.2, 1.5);
    ctx.fillStyle = STEEL;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = label;
    ctx.fillRect(1.6, 2.6 + i * 4.2, 2.6, 2);
  });
  ctx.restore();
}

function head(ctx: CanvasRenderingContext2D, cx: number, cy: number, face: "happy" | "focus" | "dizzy", tilt = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  // ears
  for (const ex of [-10, 10]) {
    ctx.beginPath();
    ctx.arc(ex, 1, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = SKIN;
    ctx.fill();
    ctx.stroke();
  }
  // face
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fillStyle = SKIN;
  ctx.fill();
  ctx.stroke();
  // cheeks
  ctx.fillStyle = "rgba(232,65,44,0.3)";
  ctx.beginPath();
  ctx.ellipse(-5.5, 3.5, 2.2, 1.3, 0, 0, Math.PI * 2);
  ctx.ellipse(6.5, 3.5, 2.2, 1.3, 0, 0, Math.PI * 2);
  ctx.fill();
  // eyes
  ctx.fillStyle = INK;
  if (face === "dizzy") {
    ctx.lineWidth = 1.6;
    for (const ex of [-3, 4]) {
      ctx.beginPath();
      ctx.moveTo(ex - 1.8, -1.8);
      ctx.lineTo(ex + 1.8, 1.8);
      ctx.moveTo(ex + 1.8, -1.8);
      ctx.lineTo(ex - 1.8, 1.8);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(1, 6, 2, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    for (const ex of [-3, 4]) {
      ctx.beginPath();
      ctx.ellipse(ex, face === "focus" ? 0.5 : -0.5, 1.6, face === "focus" ? 1.4 : 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = WHITE;
    ctx.fillRect(-2.6, -1.6, 0.9, 0.9);
    ctx.fillRect(4.4, -1.6, 0.9, 0.9);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (face === "happy") ctx.arc(0.5, 3.5, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    else {
      ctx.moveTo(-1.5, 5);
      ctx.lineTo(3, 4.6);
    }
    ctx.stroke();
  }
  // Gandhi topi with sunglasses pushed up on it
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-10, -5);
  ctx.lineTo(-8, -13);
  ctx.quadraticCurveTo(0, -16.5, 8, -13);
  ctx.lineTo(10, -5);
  ctx.quadraticCurveTo(0, -8, -10, -5);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.roundRect(-5, -12, 4.2, 2.6, 1);
  ctx.roundRect(0.8, -12, 4.2, 2.6, 1);
  ctx.fill();
  ctx.restore();
}

/** Body (kurta, scarf, badge) as a rounded block. */
function kurta(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // buttons
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(x + w / 2 + 1, y + 5, 0.9, 0, Math.PI * 2);
  ctx.arc(x + w / 2 + 1, y + 9, 0.9, 0, Math.PI * 2);
  ctx.fill();
  // the red "T" badge
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 4, 6, 5, 1.2);
  ctx.fillStyle = CHILLI;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // lime scarf at the collar
  line(ctx, [[x + 2, y + 1], [x + w / 2, y + 4], [x + w - 2, y + 1]], 4.5, INK);
  line(ctx, [[x + 2, y + 1], [x + w / 2, y + 4], [x + w - 2, y + 1]], 2.4, LIME);
}

export function drawDabbawala(ctx: CanvasRenderingContext2D, x: number, feetY: number, pose: Pose, t: number, crashAge = 0) {
  const phase = t * 14;
  if (pose === "duck") {
    // a low slide: legs out front, body leaned back, head ducked, tiffin hugged
    const y = feetY;
    limb(ctx, [[x + 8, y - 10], [x + 18, y - 4], [x + 27, y - 3]]);
    shoe(ctx, x + 27, y - 1, 0.1);
    limb(ctx, [[x + 9, y - 10], [x + 14, y - 3], [x + 22, y - 1]]);
    shoe(ctx, x + 22, y + 1);
    // kept under 30 px tall (the ducking height), so it visibly clears the wires
    kurta(ctx, x + 1, y - 18, 18, 10);
    tiffin(ctx, x + 18, y - 15, 0.2);
    limb(ctx, [[x + 12, y - 15], [x + 19, y - 11]], SKIN, 3.2);
    head(ctx, x + 6, y - 17, "focus", -0.45);
    return;
  }
  if (pose === "crash") {
    // tumbling backwards, tiffin flying with its lid popped, stars round the head
    const spin = Math.min(1, crashAge * 2.2);
    const y = feetY;
    ctx.save();
    ctx.translate(x + 14, y - 14);
    ctx.rotate(-1.25 * spin);
    ctx.translate(-(x + 14), -(y - 14));
    limb(ctx, [[x + 10, y - 14], [x + 4, y - 4], [x + 2, y + 2]]);
    limb(ctx, [[x + 16, y - 14], [x + 22, y - 6], [x + 28, y - 8]]);
    shoe(ctx, x + 2, y + 3, -0.6);
    shoe(ctx, x + 28, y - 6, 0.8);
    kurta(ctx, x + 4, y - 34, 20, 21);
    limb(ctx, [[x + 6, y - 30], [x - 4, y - 40]], SKIN, 3.2);
    limb(ctx, [[x + 22, y - 30], [x + 32, y - 40]], SKIN, 3.2);
    head(ctx, x + 14, y - 44, "dizzy", 0.3);
    ctx.restore();
    const fly = crashAge * 60;
    tiffin(ctx, x + 30 + fly * 0.8, y - 60 - fly * 0.6 + crashAge * crashAge * 120, crashAge * 6, 4 + crashAge * 10);
    ctx.fillStyle = HALDI;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const a = crashAge * 6 + (i * Math.PI * 2) / 3;
      const sx = x + 6 + Math.cos(a) * 12;
      const sy = y - 62 + Math.sin(a) * 4;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? 1.6 : 3.6;
        const b = (k * Math.PI) / 5;
        ctx.lineTo(sx + Math.cos(b) * r, sy + Math.sin(b) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    return;
  }
  const y = feetY;
  if (pose === "jump") {
    // knees tucked, tiffin raised high
    limb(ctx, [[x + 10, y - 20], [x + 6, y - 12], [x + 12, y - 8]]);
    limb(ctx, [[x + 17, y - 20], [x + 22, y - 14], [x + 18, y - 9]]);
    shoe(ctx, x + 12, y - 7, 0.3);
    shoe(ctx, x + 18, y - 8, -0.2);
    kurta(ctx, x + 4, y - 38, 20, 20);
    limb(ctx, [[x + 7, y - 34], [x - 2, y - 44]], SKIN, 3.2);
    limb(ctx, [[x + 21, y - 34], [x + 27, y - 46]], SKIN, 3.2);
    tiffin(ctx, x + 23, y - 60, -0.2);
    head(ctx, x + 14, y - 46, "happy");
    return;
  }
  // run (or stand): legs swing, the body bobs, the tiffin swings in the front hand
  const swing = pose === "run" ? Math.sin(phase) : 0;
  const bob = pose === "run" ? Math.abs(Math.cos(phase)) * 2 : 0;
  const hip: [number, number] = [x + 13, y - 17 - bob];
  for (const s of [swing, -swing]) {
    const knee: [number, number] = [hip[0] + s * 6, hip[1] + 8];
    const foot: [number, number] = [hip[0] + s * 10, y - (s > 0.3 ? 3 : 0) - bob * 0.3];
    limb(ctx, [hip, knee, foot]);
    shoe(ctx, foot[0], foot[1] + 1, s * 0.3);
  }
  kurta(ctx, x + 4, y - 37 - bob, 20, 21);
  limb(ctx, [[x + 8, y - 33 - bob], [x + 4 - swing * 6, y - 24 - bob]], SKIN, 3.2);
  limb(ctx, [[x + 20, y - 33 - bob], [x + 26 + swing * 4, y - 25 - bob]], SKIN, 3.2);
  tiffin(ctx, x + 22 + swing * 4, y - 25 - bob, swing * 0.25);
  head(ctx, x + 14, y - 45 - bob, pose === "run" ? "focus" : "happy");
}
