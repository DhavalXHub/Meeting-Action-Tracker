import { DATABASE, expect, join, newTeam, saveMeeting, signIn, signUp, test } from "./fixtures";

const NOTES = "Asha will send the budget by Friday.\nRahul will book the hall by Monday.\nDecision: we launch in March.\nOpen question: who hosts the demo?";

test("a team works through a meeting together", async ({ page, browser }) => {
  await newTeam(page);
  const { page: rahul, link } = await join(browser, page, "Rahul Sharma");
  await saveMeeting(page, "Launch call", NOTES);
  await expect(page.getByText("We launch in March.", { exact: true })).toBeVisible();

  // Rahul gets a message, sees only their own task, and cannot read the notes.
  await rahul.reload();
  await rahul.getByRole("link", { name: /Updates.*1 unread/ }).first().click();
  await rahul.getByRole("button", { name: /Book the hall.*Asha Mehta gave you this task/ }).click();
  await rahul.getByRole("button", { name: "Accept" }).click();
  await rahul.getByRole("button", { name: "Ask for a new date" }).click();
  await rahul.getByLabel("New date").fill("2030-05-06");
  await rahul.getByLabel("Reason").fill("The hall is closed that day");
  await rahul.getByRole("button", { name: "Send to admins" }).click();
  await expect(rahul.getByText("You asked for a new date.")).toBeVisible();
  await rahul.getByLabel("Write a comment").fill("The caretaker is back in May: https://example.com/hall");
  await rahul.getByRole("button", { name: "Send", exact: true }).click();
  await expect(rahul.getByRole("link", { name: "https://example.com/hall" })).toBeVisible();
  await rahul.getByRole("button", { name: "Close" }).click();
  await rahul.getByRole("link", { name: "Meetings" }).first().click();
  await rahul.getByRole("link", { name: /Launch call/ }).click();
  await expect(rahul.getByText("We launch in March.")).toBeVisible();
  await expect(rahul.getByText("Send the budget")).toHaveCount(0);
  await expect(rahul.getByRole("heading", { name: "Notes" })).toHaveCount(0);

  // Asha answers, and the date moves.
  await page.goto("/updates");
  await expect(page.getByText("“The hall is closed that day”")).toBeVisible();
  await page.getByRole("button", { name: "Move the date: Book the hall" }).click();
  await expect(page.getByText("Request approved")).toBeVisible();
  await rahul.goto("/my");
  await rahul.getByRole("button", { name: /^Book the hall/ }).click();
  await rahul.getByText(/^History/).click();
  await expect(rahul.getByText(/Asha Mehta changed the deadline from .* to .*2030/)).toBeVisible();

  // Removing Rahul hands over the work, and the link they came with no longer lets anyone in.
  await page.getByRole("link", { name: "People" }).click();
  await page.getByRole("button", { name: "Edit Rahul Sharma" }).click();
  await page.getByRole("button", { name: "Remove from workspace" }).click();
  await page.getByLabel("Give their 1 open task to").selectOption({ label: "Asha Mehta" });
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Rahul Sharma was removed")).toBeVisible();
  await expect(page.getByRole("link", { name: "2 open" })).toBeVisible();
  await expect(page.getByText("Open invitations")).toHaveCount(0);
  await rahul.goto("/");
  await expect(rahul.getByRole("heading", { name: "Welcome, Rahul Sharma" })).toBeVisible();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: "This invitation cannot be used" })).toBeVisible();
});

test("a recap link works without an account until it is stopped", async ({ page, browser }) => {
  await newTeam(page);
  await saveMeeting(page, "Launch call", NOTES);
  await page.getByRole("button", { name: "Share a link" }).click();
  await page.getByRole("button", { name: "Create link" }).click();
  const link = await page.getByRole("textbox", { name: "Link", exact: true }).inputValue();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: "Launch call" })).toBeVisible();
  await expect(guest.getByText("Send the budget")).toBeVisible();
  await expect(guest.getByText("Asha will send the budget by Friday")).toHaveCount(0);
  await page.getByRole("button", { name: /^Stop the link/ }).click();
  await expect(page.getByText("Links that work now")).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "This recap cannot be opened" })).toBeVisible();
});

test("unfinished work can be continued on another device", async ({ page, browser }) => {
  const email = await newTeam(page);
  await page.getByRole("link", { name: "New meeting" }).click();
  await page.getByLabel("Meeting title").fill("Half done");
  await page.getByLabel("Notes or transcript").fill(NOTES);
  await page.getByRole("button", { name: "Find tasks" }).click();
  await page.getByLabel("Task", { exact: true }).first().fill("Changed by hand");
  await expect(page.getByText("Draft saved")).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await signIn(other, email);
  await other.getByRole("link", { name: "New meeting" }).click();
  await expect(other.getByLabel("Meeting title")).toHaveValue("Half done");
  await expect(other.getByLabel("Task", { exact: true }).first()).toHaveValue("Changed by hand");
});

test("a recording becomes notes", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "this test browser has no pretend microphone");
  await newTeam(page);
  await page.getByRole("link", { name: "New meeting" }).click();
  await page.getByRole("button", { name: "Use audio" }).click();
  await page.getByLabel(/Everyone being recorded/).check();
  await page.getByRole("button", { name: "Start recording" }).click();
  await expect(page.getByText("Recording: 0:03")).toBeVisible();
  await page.getByRole("button", { name: "Stop and write it down" }).click();
  await expect(page.getByLabel("Notes or transcript")).toHaveValue("Rahul will book the hall by Friday.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("closing the recording window stops the old recording, also when another one starts", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "this test browser has no pretend microphone");
  await newTeam(page);
  await page.getByRole("link", { name: "New meeting" }).click();
  let answerFirst = () => {};
  const first = new Promise<void>((resolve) => (answerFirst = resolve));
  let asked = 0;
  await page.route("**/api/transcribe", async (r) => {
    const text = ++asked === 1 ? "The wrong recording." : "The right recording.";
    if (asked === 1) await first;
    await r.fulfill({ json: { text } });
  });
  const record = async () => {
    await page.getByRole("button", { name: "Use audio" }).click();
    await page.getByLabel(/Everyone being recorded/).check();
    await page.getByRole("button", { name: "Start recording" }).click();
    await expect(page.getByText("Recording: 0:02")).toBeVisible();
  };
  await record();
  await page.getByRole("button", { name: "Stop and write it down" }).click();
  await expect(page.getByText("Writing it down: part 1 of 1")).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await record();
  const done = page.waitForResponse("**/api/transcribe");
  answerFirst();
  await done;
  await page.getByRole("button", { name: "Stop and write it down" }).click();
  await expect(page.getByLabel("Notes or transcript")).toHaveValue("The right recording.");
});

test("an invitation survives the trip through a confirmation email, but not being cancelled", async ({ page, browser }) => {
  await newTeam(page);
  const { link } = await join(browser, page, "Rahul Sharma");
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole("heading", { name: "Join Checkout team" })).toBeVisible();
  // The account service sends people back with its own values after "#".
  await visitor.goto("/privacy");
  await visitor.goto("/join#error=access_denied&error_code=otp_expired");
  await expect(visitor.getByRole("heading", { name: "Join Checkout team" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel invitation for anyone with the link" }).click();
  await expect(page.getByText("Open invitations")).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.getByRole("heading", { name: "This invitation cannot be used" })).toBeVisible();
});

test("people who give up their own admin role see the member screens at once", async ({ page, browser }) => {
  await newTeam(page);
  await join(browser, page, "Rahul Sharma");
  await page.reload();
  await page.getByLabel("Role of Rahul Sharma").selectOption({ label: "Owner" });
  await expect(page.getByText("Rahul Sharma is now an owner")).toBeVisible();
  await page.getByLabel("Role of Asha Mehta").selectOption({ label: "Member" });
  await expect(page.getByText("Only admins can manage people")).toBeVisible();
  await expect(page.getByRole("link", { name: "New meeting" })).toHaveCount(0);
});

test("search finds words in notes and decisions", async ({ page }) => {
  await newTeam(page);
  await saveMeeting(page, "Launch call", NOTES);
  await page.getByRole("link", { name: "Search" }).click();
  await page.getByLabel("Search everything").fill("march");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("link", { name: /We launch in March/ })).toBeVisible();
  await page.getByLabel("Search everything").fill("zebra");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("Nothing found for “zebra”")).toBeVisible();
});

test("settings: names, calendar address, a second workspace, and leaving for good", async ({ page }) => {
  const email = await newTeam(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Name").first().fill("Asha M.");
  await page.getByRole("button", { name: "Save" }).first().click();
  await expect(page.getByText("Account saved")).toBeVisible();
  await page.getByRole("button", { name: "Create the address" }).click();
  const calendar = await page.request.get(await page.getByRole("textbox", { name: "Link", exact: true }).inputValue());
  expect(await calendar.text()).toContain("BEGIN:VCALENDAR");

  await page.getByRole("button", { name: "New workspace" }).click();
  await page.getByLabel("Workspace name").fill("Second team");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByLabel("Workspace", { exact: true })).toHaveValue(/.+/);
  await expect(page.getByLabel("Workspace", { exact: true }).locator("option:checked")).toHaveText("Second team");
  await page.getByRole("button", { name: "Delete this workspace" }).click();
  await page.getByLabel("Type Second team to confirm").fill("Second team");
  await page.getByRole("button", { name: "Delete workspace" }).click();
  await expect(page.getByText("Checkout team").first()).toBeVisible();

  await page.getByRole("button", { name: "Delete your account" }).click();
  await page.getByLabel("Type delete to confirm").fill("delete");
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(email).toContain("asha");
});

test("signing out closes the workspace", async ({ page }) => {
  const email = await newTeam(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await signIn(page, email);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
});

test("a password reset link leads to a new password", async ({ page, request }) => {
  const reply = await request.post(`${DATABASE}/auth/v1/signup`, { data: { email: `reset-${crypto.randomUUID()}@example.com`, password: "an-old-password", data: { full_name: "Asha" } } });
  const { access_token, refresh_token } = await reply.json();
  await page.goto(`/reset-password#access_token=${access_token}&refresh_token=${refresh_token}&expires_in=3600&expires_at=4102444800&token_type=bearer&type=recovery`);
  await page.getByLabel("New password").fill("a-new-test-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("heading", { name: "Your password is changed" })).toBeVisible();
});

test.describe("when the server fails", () => {
  test.use({ allowedErrors: /500/ });
  const broken = { status: 500, json: { error: "Something went wrong on our side. Please try again." } };
  test("a change that was not saved is undone, with a message", async ({ page }) => {
    await newTeam(page);
    await saveMeeting(page, "Launch call", NOTES);
    await page.route("**/api/tasks/*", (r) => (r.request().method() === "PATCH" ? r.fulfill(broken) : r.continue()));
    await page.getByRole("button", { name: "Complete Send the budget" }).click();
    await expect(page.getByText("Something went wrong on our side")).toBeVisible();
    await expect(page.getByRole("button", { name: "Complete Send the budget" })).toBeVisible();
  });
  test("adding what was missed can be tried again without adding it twice", async ({ page }) => {
    await newTeam(page);
    await saveMeeting(page, "Launch call", NOTES);
    await page.getByRole("button", { name: "Look for anything missed" }).click();
    await page.getByRole("button", { name: "Add a task" }).click();
    await page.getByLabel("Task", { exact: true }).fill("Order the cake");
    await page.getByLabel(/Optional\. Shown on/).fill("A short call.");
    await page.route("**/api/meetings/*", (r) => (r.request().method() === "PATCH" ? r.fulfill(broken) : r.continue()));
    await page.getByRole("button", { name: "Add 1 task" }).click();
    await expect(page.getByText("Something went wrong on our side")).toBeVisible();
    await page.unroute("**/api/meetings/*");
    await page.getByRole("button", { name: "Add 1 task" }).click();
    await expect(page.getByText("Added 1 task")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Order the cake/ })).toHaveCount(1);
  });
  test("an account that does not load is explained and can be retried", async ({ page }) => {
    await page.route("**/api/account", (r) => r.fulfill(broken));
    await signUp(page, "Asha Mehta");
    await expect(page.getByRole("heading", { name: /your account did not load/ })).toBeVisible();
    await page.unroute("**/api/account");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Welcome, Asha Mehta" })).toBeVisible();
  });
  test("a new workspace that does not load can be opened by trying again, without making a second one", async ({ page }) => {
    await signUp(page, "Asha Mehta");
    await page.getByLabel("Workspace name").fill("Checkout team");
    await page.route("**/api/account", (r) => r.fulfill(broken));
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page.getByText("Something went wrong on our side")).toBeVisible();
    await page.unroute("**/api/account");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    const workspaces = page.waitForResponse("**/api/workspaces");
    await page.reload();
    expect(await (await workspaces).json()).toHaveLength(1);
  });
  test("an answer that arrives cut off counts as a failure, not as an empty account", async ({ page }) => {
    await page.route("**/api/account", (r) => r.fulfill({ contentType: "application/json", body: '{"id":"' }));
    await signUp(page, "Asha Mehta");
    await expect(page.getByText("The answer did not arrive in full. Try again.")).toBeVisible();
  });
});
