import { test as setup } from "@playwright/test";

// Sign in once as a demo account (published in the README; orders are simulated) and keep the
// session for every signed-in test, instead of logging in per test and tripping the login limit.
setup("sign in as a demo account", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel(/email/i).fill("kabir@twiggy.test");
  await page.getByLabel(/password/i).fill("twiggy-demo-2026");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.context().storageState({ path: "e2e/.auth/demo.json" });
});
