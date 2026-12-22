/** Render Genie's moods to static SVG files for the README and docs. */
import { writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { GenieMascot, type Mood } from "../src/components/genie-mascot";

for (const mood of ["happy", "thinking", "stop", "party", "sleepy"] as Mood[]) {
  const svg = renderToStaticMarkup(<GenieMascot mood={mood} size={220} animated={false} />).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
  writeFileSync(`docs/images/genie-${mood}.svg`, svg);
}
console.log("exported");
