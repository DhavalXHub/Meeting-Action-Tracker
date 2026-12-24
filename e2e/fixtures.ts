import { expect, test as base } from "@playwright/test";

/** A made-up account service. Every request to it is answered by the test, so nothing leaves this computer. */
export const FAKE_SUPABASE = "https://db.test";

/** Every test also fails if the page logs an error, which includes security policy violations. */
export const test = base.extend<{ allowedErrors: RegExp | null }>({
  allowedErrors: [null, { option: true }],
  page: async ({ page, allowedErrors }, run) => {
    const problems: string[] = [];
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(e.message));
    await page.route(`${FAKE_SUPABASE}/**`, (route) => route.fulfill({ json: { external: { google: true } } }));
    await run(page);
    expect(problems.filter((p) => !allowedErrors?.test(p))).toEqual([]);
  },
});
export { expect };
