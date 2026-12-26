import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PUBLIC = ["/", "/safety", "/evals", "/connect", "/privacy", "/login", "/signup", "/verify", "/play", "/offline", "/embed/R008"];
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

async function check(page: Page, path: string) {
  const errors = watchConsole(page);
  const res = await page.goto(path, { waitUntil: "networkidle" });
  expect(res?.status(), `${path} status`).toBeLessThan(400);
  await expect(page.locator("main").first()).toBeVisible();
  // Measure what people see: after the web fonts have loaded (a fallback font is wider).
  await page.evaluate(() => document.fonts.ready);
  // Nothing wider than the screen (no sideways scrolling on a phone).
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(1);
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
