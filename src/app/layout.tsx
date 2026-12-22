import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans, Space_Mono } from "next/font/google";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["400", "600", "700", "800"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const spaceMono = Space_Mono({ variable: "--font-space-mono", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "dabba · Twiggy Genie — order food from any AI", template: "%s · dabba" },
  description:
    "Order food from Claude, ChatGPT, Cursor or Twiggy's own chat, over MCP. Diet, allergies and budget are enforced in code, and nothing is ordered without your yes. ",
  icons: { icon: "/favicon.svg" },
  openGraph: {
    title: "dabba · Twiggy Genie — order food from any AI",
    description: "A Gen-Z dabbawala in your AI assistant. Never the wrong dabba.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = { themeColor: "#fff7e8" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${jakarta.variable} ${spaceMono.variable} h-full`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
