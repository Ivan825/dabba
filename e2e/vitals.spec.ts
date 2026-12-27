import { expect, test } from "@playwright/test";

/**
 * Core Web Vitals on a phone with a slowed CPU (4×) and network (~fast 3G): largest contentful
 * paint, layout shift and main-thread blocking, for the pages a judge opens first. A budget, so a
 * heavy change fails CI instead of shipping.
 */
const PAGES = ["/", "/safety", "/connect", "/login", "/evals", "/docs"];
test.describe("vitals", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "CDP throttling is Chromium-only");
  // Speed is measured on a production deployment; a local dev server compiles on demand.
  test.skip(!(process.env.BASE_URL ?? "").startsWith("https://"), "measured on the deployed site");
  for (const path of PAGES) {
    test(`${path} stays fast on a slow phone`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await page.addInitScript(() => {
        const w = window as unknown as { __v: { lcp: number; cls: number; tbt: number; shifts: string[] } };
        w.__v = { lcp: 0, cls: 0, tbt: 0, shifts: [] };
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__v.lcp = Math.max(w.__v.lcp, e.startTime); }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] })[]) {
            if (e.hadRecentInput) continue;
            w.__v.cls += e.value;
            // Which elements moved, so a shift seen only on another machine can be found.
            for (const s of e.sources ?? []) {
              const n = s.node as HTMLElement | undefined;
              if (n) w.__v.shifts.push(`${e.value.toFixed(3)} ${n.nodeName.toLowerCase()}.${String(n.className ?? "").slice(0, 40)} "${(n.textContent ?? "").trim().slice(0, 30)}"`);
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__v.tbt += Math.max(0, e.duration - 50); }).observe({ type: "longtask", buffered: true });
      });
      await page.goto(path, { waitUntil: "load" });
      await page.waitForTimeout(2500);
      const v = await page.evaluate(() => (window as unknown as { __v: { lcp: number; cls: number; tbt: number; shifts: string[] } }).__v);
      console.log(`${path}: LCP ${(v.lcp / 1000).toFixed(2)} s, CLS ${v.cls.toFixed(3)}, blocking ${Math.round(v.tbt)} ms${v.cls > 0.05 ? `; shifted: ${v.shifts.slice(0, 6).join(" | ")}` : ""}`);
      // LCP and CLS must be in Google's "good" range (under 2.5 s, under 0.1). Blocking time must stay out of
      // "poor" (under 600 ms): a shared CI runner slowed 4x is much slower than a real phone (87-385 ms
      // there, 1-160 ms measured from a laptop), so the 200 ms "good" line would only measure the runner.
      expect(v.lcp, `${path} LCP`).toBeLessThan(2500);
      expect(v.cls, `${path} CLS`).toBeLessThan(0.1);
      expect(v.tbt, `${path} blocking time`).toBeLessThan(600);
    });
  }
});
