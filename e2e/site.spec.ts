import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PUBLIC = ["/", "/safety", "/evals", "/docs", "/connect", "/privacy", "/login", "/signup", "/verify", "/play", "/offline", "/embed/R008"];
const SIGNED_IN = ["/app", "/browse", "/orders", "/meals", "/profile", "/tools", "/checkout", "/help", "/browse/R008"];

/** Console errors on the page, ignoring the browser's own noise we don't control. */
function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon|Download the React DevTools|net::ERR_BLOCKED_BY_CLIENT/.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

/** Leaf elements that stick out past the screen and aren't inside a box that clips or scrolls them. */
async function expectNoSidewaysScroll(page: Page, path: string, letterSpacing: string) {
  const r = await page.evaluate((spacing) => {
    // A constructed stylesheet adds no DOM node, so React hydration still sees the HTML it rendered.
    const sheet = new CSSStyleSheet();
    if (spacing) {
      sheet.replaceSync(`body * { letter-spacing: ${spacing} !important; }`);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }
    const w = document.documentElement.clientWidth;
    const overflow = document.documentElement.scrollWidth - w;
    const clipped = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o !== "visible" && p.getBoundingClientRect().right <= w + 1) return true;
      }
      return false;
    };
    const culprits =
      overflow > 1
        ? [...document.querySelectorAll("body *")]
            .filter((el) => el.getBoundingClientRect().right > w + 1 && !clipped(el) && ![...el.children].some((c) => c.getBoundingClientRect().right > w + 1))
            .slice(0, 6)
            .map((el) => `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).slice(0, 60)} → ${Math.round(el.getBoundingClientRect().right - w)}px: "${(el.textContent ?? "").trim().slice(0, 50)}"`)
        : [];
    if (spacing) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    return { overflow, culprits };
  }, letterSpacing);
  expect(r.overflow, `${path}${letterSpacing ? " with wider text" : ""} scrolls sideways by ${r.overflow}px; sticking out: ${r.culprits.join(" | ")}`).toBeLessThanOrEqual(1);
}

async function check(page: Page, path: string) {
  const errors = watchConsole(page);
  const res = await page.goto(path, { waitUntil: "networkidle" });
  expect(res?.status(), `${path} status`).toBeLessThan(400);
  await expect(page.locator("main").first()).toBeVisible();
  // Measure what people see: after the web fonts have loaded (a fallback font is wider).
  await page.evaluate(() => document.fonts.ready);
  // Nothing wider than the screen (no sideways scrolling on a phone), measured as rendered and again
  // with text about 6% wider, as on machines whose fonts run wider (Linux CI did, by 6–15px).
  await expectNoSidewaysScroll(page, path, "");
  await expectNoSidewaysScroll(page, path, process.env.WIDE_TEXT ?? "0.05em");
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length} node(s)`), `${path} accessibility`).toEqual([]);
  expect(errors, `${path} console errors`).toEqual([]);
}

test.describe("public pages", () => {
  for (const path of PUBLIC) test(path, async ({ page }) => check(page, path));
});

test.describe("signed in as a demo account", () => {
  test.use({ storageState: "e2e/.auth/demo.json" });
  for (const path of SIGNED_IN) test(path, async ({ page }) => check(page, path));

  test("the tool console runs a search and shows the raw result", async ({ page }) => {
    await page.goto("/tools");
    await page.getByRole("button", { name: /^Run search_restaurants/ }).click();
    await expect(page.getByRole("status")).toContainText(/ok/);
    await expect(page.getByLabel("Result")).toContainText('"restaurants"');
  });
});
