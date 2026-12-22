/**
 * Builds the narrated demo video from scene screenshots.
 *
 *   pnpm demo:video <frames-dir> [voice]
 *
 * <frames-dir> holds s01.jpg … s14.jpg (1440-wide browser screenshots of the scenes below).
 * Each scene gets: the screenshot on a 1440×810 canvas, a caption bar, and one narration line.
 * Scene length follows the narration.
 * Output: public/demo/dabba-demo.mp4 (served at /demo/dabba-demo.mp4) and a poster frame.
 *
 * Voice: Kokoro-82M (Apache-2.0) through kokoro-js, default voice af_heart. The first run
 * downloads the ONNX weights from Hugging Face (onnx-community/Kokoro-82M-v1.0-ONNX, q8, ~90 MB);
 * later runs use the local cache. DEMO_TTS=say uses macOS `say` instead (offline; voice e.g. Rishi).
 * Needs ffmpeg on PATH.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { KokoroTTS } from "kokoro-js";
import sharp from "sharp";

type Scene = { id: string; caption: string; line: string };

/** Pronunciation hints in kokoro-js's [word](/IPA/) form, for words an English voice would guess wrong. */
const SAY_AS: [RegExp, string][] = [
  [/\bdabba\b/gi, "[dabba](/dˈʌbbɑː/)"],
  [/\bhaan\b/gi, "[haan](/hˈɑːn/)"],
  [/\bchikki\b/gi, "[chikki](/ʧˈɪkki/)"],
  [/\bHinglish\b/g, "[Hinglish](/hˈɪŋɡlɪʃ/)"],
];

export const SCENES: Scene[] = [
  { id: "s01", caption: "dabba · Twiggy Genie: order food from any AI, rules enforced in code",
    line: "This is dabba: Twiggy Genie. Order food from any AI assistant, and the rules that keep you safe live in the server, not the prompt." },
  { id: "s02", caption: "Profile: veg · no peanuts · ₹500 budget · remembers your usual",
    line: "Genie knows Asha. Vegetarian, allergic to peanuts, budget five hundred rupees. It even remembers her usual." },
  { id: "s03", caption: "Hinglish request → search → cart → preview, then it waits for a yes",
    line: "She asks in Hinglish for something spicy under three hundred, in thirty minutes. Every tool call is visible, and the preview waits for her yes." },
  { id: "s04", caption: "Peanut dish refused by code · the old preview is voided",
    line: "She asks to add peanut chikki. Code refuses it, because of her allergy. And because she tried to change the order, the old preview is now void." },
  { id: "s05", caption: "place_order is blocked until a fresh preview is shown",
    line: "So when she says haan, placing the order is blocked by code until a fresh preview is shown. No yes to this exact cart, no order." },
  { id: "s06", caption: "Placed after a yes · live tracking",
    line: "She confirms the fresh preview. The order is placed, and tracked live." },
  { id: "s07", caption: "Every rule runs on the server, whichever AI is calling",
    line: "Every rule is enforced on the server, so it holds for Claude, Cursor, ChatGPT, or an assistant that tries to break it." },
  { id: "s08", caption: "Injected restaurant text is stripped before any model sees it",
    line: "Some restaurant listings in the dataset try to hijack the assistant. Their instructions are stripped before any model sees them." },
  { id: "s09", caption: "MCP Apps card inside Claude or ChatGPT · ₹2,000+ needs two taps",
    line: "Inside Claude or ChatGPT, the order renders as a card. Above two thousand rupees, the person has to tap twice." },
  { id: "s10", caption: "The second tap confirms the amount",
    line: "Tap again to confirm." },
  { id: "s11", caption: "Placed by a human tap, tracked in the same card",
    line: "Placed by a human tap, not by the model, and tracked in the same card." },
  { id: "s12", caption: "ES256-signed receipt, bound to the preview · /verify",
    line: "Every order comes with a signed receipt, bound to the exact preview you saw. Anyone can verify it." },
  { id: "s13", caption: "120/120 evals · 0 violations · 16/16 held-out · 44/44 red team",
    line: "And the numbers are public. A hundred and twenty out of a hundred and twenty eval runs, zero violations, sixteen of sixteen held-out conversations, forty four red-team attacks stopped." },
  { id: "s14", caption: "One-click connector (OAuth 2.1) · dabba-lake.vercel.app",
    line: "Connect your own AI in one click, with OAuth. Try it at dabba-lake dot vercel dot app." },
];

const W = 1440;
const H = 810;
const BAR = 84;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function captionSvg(text: string, index: number, total: number): Buffer {
  const progress = Math.round((W * (index + 1)) / total);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${BAR}">
      <rect width="${W}" height="${BAR}" fill="#16120f" fill-opacity="0.94"/>
      <rect width="${progress}" height="5" fill="#c6ff3d"/>
      <text x="${W / 2}" y="${BAR / 2 + 14}" text-anchor="middle" font-family="Helvetica Neue, Arial, sans-serif"
        font-size="30" font-weight="700" fill="#c6ff3d">${esc(text)}</text>
    </svg>`,
  );
}

async function frame(src: string, caption: string, index: number, total: number, out: string) {
  const shot = await sharp(src).resize({ width: W, height: H - BAR, fit: "contain", position: "top", background: "#fff7e8" }).toBuffer();
  await sharp({ create: { width: W, height: H, channels: 3, background: "#fff7e8" } })
    .composite([
      { input: shot, top: 0, left: 0 },
      { input: captionSvg(caption, index, total), top: H - BAR, left: 0 },
    ])
    .png()
    .toFile(out);
}

/** Title card: used as the poster and as the video's first second. */
async function titleCard(out: string, length: string) {
  const mascot = await sharp(readFileSync("docs/images/genie-party.svg")).resize({ height: 560 }).png().toBuffer();
  const text = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <style>text { font-family: "Helvetica Neue", Arial, sans-serif; fill: #16120f; }</style>
      <rect x="110" y="226" width="300" height="46" rx="23" fill="#c6ff3d" stroke="#16120f" stroke-width="3"/>
      <text x="260" y="257" text-anchor="middle" font-size="22" font-weight="700">TWIGGY GENIE · TOUR</text>
      <text x="110" y="400" font-size="128" font-weight="800">dabba<tspan fill="#e8452c">.</tspan></text>
      <text x="110" y="470" font-size="40" font-weight="700">Order food from any AI.</text>
      <text x="110" y="522" font-size="40" font-weight="700" fill="#e8452c">Rules enforced in code.</text>
      <g transform="translate(110 575)">
        <circle cx="34" cy="34" r="34" fill="#16120f"/>
        <path d="M26 18 L52 34 L26 50 Z" fill="#c6ff3d"/>
        <text x="86" y="44" font-size="28" font-weight="600" fill="#4a4038">${length} · with sound</text>
      </g>
    </svg>`,
  );
  await sharp({ create: { width: W, height: H, channels: 3, background: "#fff7e8" } })
    .composite([
      { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><circle cx="1060" cy="420" r="300" fill="#ffc93c"/></svg>`), top: 0, left: 0 },
      { input: mascot, top: 130, left: 1060 - Math.round(((560 * 220) / 250) / 2) },
      { input: text, top: 0, left: 0 },
    ])
    .png()
    .toFile(out);
}

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
const seconds = (file: string) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim());

type Speaker = (text: string, out: string) => Promise<void>;

async function speaker(voice: string | undefined): Promise<Speaker> {
  if (process.env.DEMO_TTS === "say") {
    return async (text, out) => {
      run("say", ["-v", voice ?? "Rishi", "-r", "180", "-o", out.replace(/\.wav$/, ".aiff"), text]);
      run("ffmpeg", ["-y", "-i", out.replace(/\.wav$/, ".aiff"), out]);
    };
  }
  const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
  const v = (voice ?? "af_heart") as Parameters<typeof tts.generate>[1] extends { voice?: infer V } ? V : never;
  return async (text, out) => {
    const hinted = SAY_AS.reduce((t, [re, to]) => t.replace(re, to), text);
    const audio = await tts.generate(hinted, { voice: v, speed: Number(process.env.DEMO_SPEED ?? 1.1) });
    await audio.save(out);
  };
}

async function main() {
  const [framesDir, voice] = process.argv.slice(2);
  if (!framesDir) throw new Error("usage: pnpm demo:video <frames-dir> [voice]");
  const outDir = resolve("public/demo");
  mkdirSync(outDir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), "dabba-video-"));
  const clips: string[] = [];
  const speak = await speaker(voice);

  // Narration first: the title card shows the real running time.
  const durations: string[] = [];
  for (const s of SCENES) {
    const wav = join(tmp, `${s.id}.wav`);
    await speak(s.line, wav);
    durations.push((seconds(wav) + 0.6).toFixed(2));
  }
  const total = Math.round(1.5 + durations.reduce((a, d) => a + Number(d), 0));
  const length = `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;

  const title = join(tmp, "title.png");
  await titleCard(title, length);
  await sharp(title).jpeg({ quality: 84 }).toFile(join(outDir, "dabba-demo-poster.jpg"));
  const titleClip = join(tmp, "s00.mp4");
  run("ffmpeg", ["-y", "-loop", "1", "-i", title, "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "1.5", "-r", "30",
    "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "44100", "-b:a", "128k", titleClip]);
  clips.push(titleClip);

  for (const [i, s] of SCENES.entries()) {
    const png = join(tmp, `${s.id}.png`);
    const wav = join(tmp, `${s.id}.wav`);
    const clip = join(tmp, `${s.id}.mp4`);
    await frame(join(framesDir, `${s.id}.jpg`), s.caption, i, SCENES.length, png);
    const dur = durations[i];
    run("ffmpeg", ["-y", "-loop", "1", "-i", png, "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,apad", "-t", dur, "-r", "30",
      "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "44100", "-b:a", "128k", clip]);
    clips.push(clip);
    process.stdout.write(`${s.id} ${dur}s\n`);
  }

  const list = join(tmp, "list.txt");
  writeFileSync(list, clips.map((c) => `file '${c}'\n`).join(""));
  const out = join(outDir, "dabba-demo.mp4");
  run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c:v", "libx264", "-crf", "27", "-preset", "slow",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", out]);
  console.log(`wrote ${out} · ${length} (${seconds(out).toFixed(1)}s) · ${(statSync(out).size / 1e6).toFixed(1)} MB`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
