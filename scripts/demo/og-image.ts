/** The link-preview image (public/og.png, 1200×630): the mascot, the name and the promise. `pnpm tsx scripts/demo/og-image.ts` */
import { readFileSync } from "node:fs";
import sharp from "sharp";

const W = 1200;
const H = 630;
const mascot = await sharp(readFileSync("docs/images/genie-party.svg")).resize({ height: 470 }).png().toBuffer();
const text = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <style>text { font-family: "Helvetica Neue", Arial, sans-serif; fill: #16120f; }</style>
  <rect x="70" y="92" width="270" height="44" rx="22" fill="#ffc93c" stroke="#16120f" stroke-width="3"/>
  <text x="205" y="122" text-anchor="middle" font-size="20" font-weight="700">TWIGGY GENIE · MCP</text>
  <text x="70" y="262" font-size="132" font-weight="800">dabba<tspan fill="#e8452c">.</tspan></text>
  <text x="72" y="336" font-size="42" font-weight="700">Order food from any AI.</text>
  <text x="72" y="388" font-size="42" font-weight="700" style="fill:#e8452c">Rules enforced in code.</text>
  <text x="72" y="452" font-size="24" fill="#4a4038">Diet, allergies and budget checked by the server.</text>
  <text x="72" y="484" font-size="24" fill="#4a4038">Nothing is ordered without your yes.</text>
  <rect x="70" y="526" width="380" height="50" rx="25" fill="#c6ff3d" stroke="#16120f" stroke-width="3"/>
  <text x="260" y="559" text-anchor="middle" font-size="22" font-weight="700">dabba-lake.vercel.app</text>
</svg>`);
await sharp({ create: { width: W, height: H, channels: 3, background: "#fff7e8" } })
  .composite([
    { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><circle cx="930" cy="330" r="250" fill="#ffc93c"/><rect x="0" y="${H - 14}" width="${W}" height="14" fill="#16120f"/></svg>`), top: 0, left: 0 },
    { input: mascot, top: 100, left: 930 - Math.round(((470 * 220) / 250) / 2) },
    { input: text, top: 0, left: 0 },
  ])
  .png({ compressionLevel: 9 })
  .toFile("public/og.png");
console.log("wrote public/og.png");
