import { type Browser, expect, type Page, test as base } from "@playwright/test";

export const DATABASE = "http://localhost:3113";
const PASSWORD = "a-test-password";

/** Every test also fails if a page logs an error, which includes security policy violations. */
export const test = base.extend<{ allowedErrors: RegExp | null }>({
  allowedErrors: [null, { option: true }],
  context: async ({ context, allowedErrors }, run) => {
    const problems: string[] = [];
    context.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    context.on("weberror", (e) => problems.push(e.error().message));
    await run(context);
    expect(problems.filter((p) => !allowedErrors?.test(p))).toEqual([]);
  },
});
export { expect };

/** A new address each time, because every test shares one stand-in database. */
export const address = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`;

export async function signUp(page: Page, name: string, email = address(name.split(" ")[0].toLowerCase())) {
  if (!page.url().includes("/join")) {
    await page.goto("/");
    await page.getByRole("button", { name: "Create an account" }).click();
  }
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  return email;
}
export async function signIn(page: Page, email: string) {
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
/** Signs up someone new and creates their workspace. */
export async function newTeam(page: Page, owner = "Asha Mehta", workspace = "Checkout team") {
  const email = await signUp(page, owner);
  await page.getByLabel("Workspace name").fill(workspace);
  // Sent with Enter: on Linux, Firefox can lose the press of a mouse click that follows another within a tenth of a second.
  await page.getByLabel("Workspace name").press("Enter");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  return email;
}
export async function saveMeeting(page: Page, title: string, notes: string) {
  await page.getByRole("link", { name: "New meeting" }).click();
  await page.getByLabel("Meeting title").fill(title);
  await page.getByLabel("Notes or transcript").fill(notes);
  await page.getByRole("button", { name: "Find tasks" }).click();
  await page.getByRole("button", { name: /^(Approve|Save without)/ }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}
/** Invites someone with an open link and lets them join in their own browser. */
export async function join(browser: Browser, admin: Page, name: string) {
  await admin.getByRole("link", { name: "People" }).click();
  await admin.getByRole("button", { name: "Invite" }).click();
  await admin.getByRole("button", { name: "Create link" }).click();
  const link = await admin.getByRole("textbox", { name: "Link", exact: true }).inputValue();
  await admin.getByRole("button", { name: "Close" }).click();
  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Join Checkout team" })).toBeVisible();
  const email = await signUp(page, name);
  await page.getByRole("button", { name: "Join workspace" }).click();
  await expect(page.getByRole("heading", { name: "My work" })).toBeVisible();
  return { page, email, link };
}
