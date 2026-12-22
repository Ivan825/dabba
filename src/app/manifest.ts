import type { MetadataRoute } from "next";

/** Installable as an app (PWA): Genie opens straight into the chat. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "dabba · Twiggy Genie",
    short_name: "Genie",
    description: "Order food from any AI, with your diet, allergies and budget enforced in code.",
    start_url: "/app",
    display: "standalone",
    background_color: "#fff7e8",
    theme_color: "#ffc83d",
    icons: [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
