import type { Page } from "@playwright/test";
import { expect, FAKE_SUPABASE, test } from "./fixtures";

const USER = { id: "00000000-0000-4000-8000-0000000000b1", aud: "authenticated", role: "authenticated", email: "asha@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const TOKEN = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: USER.id, exp: 4102444800 })}.${part({ fake: true })}`;
const SESSION = { access_token: TOKEN, refresh_token: "refresh", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: USER };
const PROFILE = { id: USER.id, full_name: "Asha Mehta", email: USER.email, role: "admin" };
const MEETING = { id: "00000000-0000-4000-8000-0000000000e1", title: "Budget call", meeting_date: "2026-12-16", created_by: USER.id, created_at: "2026-12-16T09:00:00Z" };
const TASK = { id: "00000000-0000-4000-8000-0000000000f1", meeting_id: MEETING.id, title: "Send the budget", description: "", owner_id: USER.id, owner_name: null, deadline: "2026-12-18", priority: "medium", status: "pending", source_context: "Asha will send the budget by Friday.", created_at: MEETING.created_at, updated_at: MEETING.created_at };

/** Answers for the account service and the app's own API. Returns the API calls it received. */
async function serve(page: Page, profile: { value: object | null } = { value: PROFILE }) {
  const calls: { call: string; token: string | undefined; body: unknown }[] = [];
  await page.route(`${FAKE_SUPABASE}/auth/v1/token**`, (r) => r.fulfill({ json: SESSION }));
  await page.route(`${FAKE_SUPABASE}/auth/v1/user**`, (r) => r.fulfill({ json: USER }));
  await page.route(`${FAKE_SUPABASE}/auth/v1/logout**`, (r) => r.fulfill({ status: 204 }));
  await page.route(`${FAKE_SUPABASE}/rest/v1/profiles**`, (r) => r.fulfill({ json: profile.value ? [profile.value] : [] }));
  await page.route("**/api/**", (r) => {
    const request = r.request();
    const path = new URL(request.url()).pathname;
    calls.push({ call: `${request.method()} ${path}`, token: request.headers().authorization, body: request.postDataJSON() });
    if (request.method() !== "GET") return r.fulfill({ status: 204 });
    if (path === "/api/profiles") return r.fulfill({ json: [PROFILE] });
    if (path === "/api/meetings") return r.fulfill({ json: [MEETING] });
    if (path === "/api/tasks") return r.fulfill({ json: [TASK] });
    return r.fulfill({ json: { original_notes: "Hello.\nAsha will send the budget by Friday." } });
  });
  return calls;
}
async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill(USER.email);
  await page.getByLabel("Password").fill("a-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("signing in opens the workspace, changes are saved, and signing out closes it", async ({ page }) => {
  const calls = await serve(page);
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.getByRole("button", { name: "Complete Send the budget" }).click();
  await expect(page.getByText("Completed: Send the budget")).toBeVisible();
  expect(calls.every((c) => c.token === `Bearer ${TOKEN}`)).toBe(true);
  expect(calls.find((c) => c.call.startsWith("PATCH"))).toMatchObject({ call: `PATCH /api/tasks/${TASK.id}`, body: { status: "completed" } });

  await page.getByRole("link", { name: /Budget call/ }).first().click();
  await expect(page.getByRole("button", { name: /Asha will send the budget by Friday\. Task:/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Budget call" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
});

test("a missing profile is explained and can be retried", async ({ page }) => {
  const profile: { value: object | null } = { value: null };
  await serve(page, profile);
  await signIn(page);
  await expect(page.getByRole("heading", { name: /your profile did not load/ })).toBeVisible();
  profile.value = PROFILE;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
});

test("a password reset link leads to a new password", async ({ page }) => {
  await serve(page);
  await page.goto(`/reset-password#access_token=${TOKEN}&refresh_token=refresh&expires_in=3600&expires_at=4102444800&token_type=bearer&type=recovery`);
  await page.getByLabel("New password").fill("a-new-test-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("heading", { name: "Your password is changed" })).toBeVisible();
});

test.describe("when saving fails", () => {
  test.use({ allowedErrors: /500/ });
  test("the old value comes back with a message", async ({ page }) => {
    await serve(page);
    await page.route("**/api/tasks/*", (r) => r.fulfill({ status: 500, json: { error: "Something went wrong on our side. Please try again." } }));
    await signIn(page);
    await page.getByRole("button", { name: "Complete Send the budget" }).click();
    await expect(page.getByText("Something went wrong on our side")).toBeVisible();
    await expect(page.getByRole("button", { name: "Complete Send the budget" })).toBeVisible();
  });
});
