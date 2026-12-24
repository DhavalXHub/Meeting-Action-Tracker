import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const PAGES = ["/", "/privacy", "/reset-password", "/join", "/recap", "/demo", "/demo/my", "/demo/agenda", "/demo/meetings", "/demo/meetings/new", "/demo/tasks", "/demo/tasks?view=board", "/demo/updates", "/demo/search?q=launch", "/demo/people", "/demo/settings"];

async function check(page: Page) {
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page).toHaveTitle(/Meeting Action Tracker/); // replaced a moment after the page itself
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

for (const [size, viewport] of Object.entries({ phone: { width: 375, height: 800 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 800 } }))
  for (const colorScheme of size === "tablet" ? (["light"] as const) : (["light", "dark"] as const))
    test.describe(`${size}, ${colorScheme}`, () => {
      test.use({ viewport, colorScheme });
      for (const path of PAGES)
        test(`${path} is accessible and fits`, async ({ page }) => {
          await page.goto(path);
          await check(page);
        });
      test("review, meeting and task dialog are accessible and fit", async ({ page }) => {
        await page.goto("/demo/meetings/new");
        await page.getByRole("button", { name: "Use sample notes" }).click();
        await page.getByRole("button", { name: "Find tasks" }).click();
        await expect(page.getByRole("heading", { name: "Check what we found" })).toBeVisible();
        await check(page);
        const keep = page.getByRole("button", { name: "Keep it anyway" });
        while (await keep.count()) await keep.first().click();
        await page.getByRole("button", { name: /^Approve/ }).click();
        await expect(page.getByRole("button", { name: "Copy recap" })).toBeVisible();
        await check(page);
        await page.locator("main li button").nth(1).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await check(page);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      });
    });

test.describe("a wrong address", () => {
  test.use({ allowedErrors: /404/ });
  test("shows a page that leads back", async ({ page }) => {
    await page.goto("/no-such-page");
    await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
    await page.getByRole("link", { name: "Go to the start" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });
});
