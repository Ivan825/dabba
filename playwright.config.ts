import { defineConfig } from "@playwright/test";

/**
 * Browser click-through of the real site at phone, tablet and desktop widths: every page loads
 * without a console error and passes axe (WCAG 2.1 A/AA). BASE_URL picks the target: the live
 * site in CI (live.yml), or a local server.
 *
 *   BASE_URL=https://dabba-lake.vercel.app pnpm e2e
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "phone-320", use: { viewport: { width: 320, height: 640 } }, dependencies: ["setup"] },
    { name: "phone-375", use: { viewport: { width: 375, height: 740 } }, dependencies: ["setup"] },
    { name: "tablet-768", use: { viewport: { width: 768, height: 1024 } }, dependencies: ["setup"] },
    { name: "desktop-1280", use: { viewport: { width: 1280, height: 800 } }, dependencies: ["setup"] },
    // Dark theme (from the device setting): axe checks contrast in it too.
    { name: "dark-375", use: { viewport: { width: 375, height: 740 }, colorScheme: "dark" }, dependencies: ["setup"] },
    { name: "dark-1280", use: { viewport: { width: 1280, height: 800 }, colorScheme: "dark" }, dependencies: ["setup"] },
  ],
});
