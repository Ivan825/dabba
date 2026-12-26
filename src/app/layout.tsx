import type { Metadata, Viewport } from "next";
import { StickerBackdrop } from "@/components/sticker-backdrop";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { THEME_SCRIPT } from "@/components/display-settings";
import { Bricolage_Grotesque, Plus_Jakarta_Sans, Space_Mono } from "next/font/google";
import "./globals.css";
import { AutoTranslate } from "@/components/auto-translate";
import { LangProvider } from "@/components/i18n";
import { dictionaryFor, isRtl, type Lang } from "@/lib/i18n/dictionary";
import { currentLang } from "@/lib/i18n/server";

// "optional": the brand fonts are preloaded and used when they arrive in time; otherwise the page keeps
// its fallback for that view instead of reflowing. On Linux and Android (no Arial to size the fallback
// against) a late swap moved the whole home page (CLS 0.37 measured on the live site).
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["400", "600", "700", "800"], display: "optional" });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], display: "optional" });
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
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "dabba: order food from any AI, rules enforced in code" }],
  },
  twitter: { card: "summary_large_image", title: "dabba · Twiggy Genie", description: "Order food from any AI. Diet, allergies and budget enforced in code.", images: ["/og.png"] },
};

export const viewport: Viewport = { themeColor: "#fff7e8" };

/** Scripts most devices have no font for: loaded only when that language is picked. */
const EXTRA_FONT: Partial<Record<Lang, string>> = {
  sat: "https://fonts.googleapis.com/css2?family=Noto+Sans+Ol+Chiki&display=swap",
  mni: "https://fonts.googleapis.com/css2?family=Noto+Sans+Meetei+Mayek&display=swap",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await currentLang();
  return (
    <html lang={lang} dir={isRtl(lang) ? "rtl" : "ltr"} className={`${bricolage.variable} ${jakarta.variable} ${spaceMono.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* Saved theme, text size and motion, applied before first paint (no flash of the wrong theme). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {EXTRA_FONT[lang] && <link rel="stylesheet" href={EXTRA_FONT[lang]} />}
      </head>
      <body className="min-h-full flex flex-col">
        <ServiceWorkerRegister />
        <StickerBackdrop />
        <LangProvider lang={lang} dict={dictionaryFor(lang)}>
          {children}
          <AutoTranslate lang={lang} />
        </LangProvider>
      </body>
    </html>
  );
}
