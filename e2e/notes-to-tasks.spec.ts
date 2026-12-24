import { strToU8, zipSync } from "fflate";
import { expect, test } from "./fixtures";

const NOTES = "Rahul will write the release checklist by Friday 25 December.\nThe design team should review the UI next week.\nPriya will not attend the demo.";

test("an admin turns notes into tasks and the owner sees only theirs", async ({ page }) => {
  await page.goto("/demo/meetings/new");
  await page.getByLabel("Meeting title").fill("Release planning");
  await page.getByLabel("Meeting date").fill("2026-12-16");
  await page.getByLabel("Notes or transcript").fill(NOTES);
  await page.getByRole("button", { name: "Find tasks" }).click();

  await expect(page.getByRole("heading", { name: "Check what we found" })).toBeVisible();
  await expect(page.getByText("“design team” is a group. Who is responsible?")).toBeVisible();
  await expect(page.getByLabel("Task", { exact: true })).toHaveCount(2);

  // A refresh must not lose the review.
  await page.reload();
  await expect(page.getByLabel("Task", { exact: true })).toHaveCount(2);

  await page.getByRole("button", { name: "Approve 2 tasks" }).click();
  await expect(page.getByRole("heading", { name: "Release planning" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Rahul will write the release checklist by Friday 25 December\. Task: Write/ })).toBeVisible();

  await page.getByLabel("View as").selectOption({ label: "Rahul Sharma (member)" });
  await page.getByRole("link", { name: "My work" }).first().click();
  await expect(page.getByText("Write the release checklist", { exact: true })).toBeVisible();
  await expect(page.getByText("Review the UI")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "New meeting" })).toHaveCount(0);
});

test("completing a task can be undone", async ({ page }) => {
  await page.goto("/demo/my");
  await page.getByLabel("View as").selectOption({ label: "Priya Patel (member)" });
  await page.getByRole("button", { name: "Complete Fix mobile login bug" }).click();
  await expect(page.getByRole("button", { name: "Complete Fix mobile login bug" })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Complete Fix mobile login bug" })).toBeVisible();
});

test("a meeting can be renamed and deleted with its tasks", async ({ page }) => {
  await page.goto("/demo/meetings");
  await page.getByRole("link", { name: /Customer feedback review/ }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await page.getByLabel("Title").fill("Feedback review");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Feedback review" })).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await page.getByRole("button", { name: "Delete meeting" }).click();
  await page.getByRole("button", { name: "Delete meeting" }).click();
  await expect(page).toHaveURL(/\/demo\/meetings$/);
  await expect(page.getByText("Feedback review")).toHaveCount(0);
  await page.goto("/demo/tasks?q=onboarding");
  await expect(page.getByText("No tasks match")).toBeVisible();
});

test("tasks can be merged, split and brought back before they are saved", async ({ page }) => {
  await page.goto("/demo/meetings/new");
  await page.getByLabel("Notes or transcript").fill("Rahul will book the hall and order lunch by Friday.\nPriya will send the invitations.");
  await page.getByRole("button", { name: "Find tasks" }).click();
  const tasks = page.getByLabel("Task", { exact: true });
  await expect(tasks).toHaveCount(2);
  await page.getByRole("button", { name: /^Split in two: Book the hall/ }).click();
  await expect(tasks).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Split in two: Order lunch" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(tasks).toHaveCount(2);
  await page.getByLabel(/^Select Book/).check();
  await page.getByLabel(/^Select Send/).check();
  await page.getByRole("button", { name: "Merge" }).click();
  await expect(tasks).toHaveCount(1);

  // The keyboard works too.
  await page.getByRole("heading", { name: "Check what we found" }).click();
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("j");
  await page.keyboard.press("Delete");
  await expect(tasks).toHaveCount(0);
  await page.keyboard.press("n");
  await page.keyboard.type("Typed by hand");
  await expect(tasks).toHaveValue("Typed by hand");
});

test("setting a field for several tasks leaves the fields that were cleared again alone", async ({ page }) => {
  await page.goto("/demo/meetings/new");
  await page.getByLabel("Notes or transcript").fill("Rahul will book the hall by 1 May 2030.\nPriya will send the invitations by 2 May 2030.");
  await page.getByRole("button", { name: "Find tasks" }).click();
  await page.getByLabel(/^Select Book/).check();
  await page.getByLabel(/^Select Send/).check();
  await page.getByLabel("Set deadline").fill("2031-01-01");
  await page.getByLabel("Set deadline").fill("");
  await page.getByLabel("Set priority").selectOption("High");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByLabel("Deadline", { exact: true }).first()).toHaveValue("2030-05-01");
  await expect(page.getByRole("combobox", { name: /^Priority/ }).last()).toHaveValue("high");
  // Undo brings back the removed task without touching what was typed since.
  await page.getByRole("button", { name: /^Remove Book/ }).click();
  await page.getByLabel("Task", { exact: true }).fill("Send all invitations");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByLabel("Task", { exact: true }).first()).toHaveValue("Book the hall");
  await expect(page.getByLabel("Task", { exact: true }).last()).toHaveValue("Send all invitations");
});

test("a task that came up again updates the open one", async ({ page }) => {
  await page.goto("/demo/meetings/new");
  await page.getByLabel("Meeting title").fill("Follow-up");
  await page.getByLabel("Notes or transcript").fill("Priya will fix the mobile login bug by 1 May 2030.");
  await page.getByRole("button", { name: "Find tasks" }).click();
  await page.getByRole("button", { name: "Update that task instead" }).click();
  await page.getByRole("button", { name: "Approve 1 task" }).click();
  await expect(page.getByText("This meeting ended without tasks.")).toBeVisible();
  await page.goto("/demo/tasks?q=mobile+login");
  await expect(page.locator("main").getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText(/May 1, 2030/)).toBeVisible();
});

test("reading saved notes again offers nothing twice", async ({ page }) => {
  await page.goto("/demo/meetings");
  await page.getByRole("link", { name: /Customer feedback review/ }).click();
  await page.getByRole("button", { name: "Look for anything missed" }).click();
  await expect(page.getByRole("heading", { name: "More from Customer feedback review" })).toBeVisible();
  await expect(page.getByLabel("Task", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});

test("a question is answered, and a meeting is archived and brought back", async ({ page }) => {
  await page.goto("/demo/agenda");
  await page.getByRole("button", { name: "Answer: Do we answer reviews in the app store?" }).click();
  await page.getByRole("textbox", { name: "Answer" }).fill("Yes, every Friday");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Do we answer reviews in the app store?")).toHaveCount(0);
  await page.goto("/demo/meetings");
  await page.getByRole("link", { name: /Customer feedback review/ }).click();
  await expect(page.getByText("Yes, every Friday")).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("button", { name: "Take out of archive" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Take out of archive" })).toHaveCount(0);
});

test("a blocked task needs a reason, on the board too, and filters can be saved", async ({ page }) => {
  await page.goto("/demo/tasks?status=pending&view=board");
  await page.getByLabel("Status of Summarise top customer complaints").selectOption("Blocked");
  await page.getByLabel("Reason").fill("No access to the reviews");
  await page.getByRole("button", { name: "Mark as blocked" }).click();
  await expect(page.getByText("Blocked: Summarise top customer complaints")).toBeVisible();
  await page.getByLabel("Any status").selectOption("Blocked");
  await expect(page.getByText("No access to the reviews")).toBeVisible();
  await page.getByRole("button", { name: "Save this filter" }).click();
  await page.getByLabel("Name").fill("Stuck");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("/demo/tasks");
  await page.getByRole("button", { name: "Stuck" }).click();
  await expect(page).toHaveURL(/status=blocked/);
});

test("filters live in the address, and several tasks can be changed at once", async ({ page }) => {
  await page.goto("/demo/tasks?status=open&owner=none");
  await expect(page.locator("main").getByRole("listitem")).toHaveCount(1);
  await page.getByLabel("Select Review the onboarding flow").check();
  await page.getByLabel("Set owner").selectOption({ label: "Alex Kim" });
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("No tasks match")).toBeVisible();
  await page.getByLabel("Any owner").selectOption({ label: "Alex Kim" });
  await expect(page).toHaveURL(/owner=0{8}/);
  await expect(page.getByText("Review the onboarding flow")).toBeVisible();
});

const pdf = (text: string) => {
  const stream = `BT /F1 12 Tf 72 700 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const start = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return Buffer.from(out);
};
const docx = (text: string) => Buffer.from(zipSync({ "word/document.xml": strToU8(`<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`) }));

for (const [name, buffer] of [
  ["Budget call.pdf", pdf("Rahul will send the budget by Friday.")],
  ["Budget call.docx", docx("Rahul will send the budget by Friday.")],
] as const)
  test(`reads notes from ${name}`, async ({ page }) => {
    await page.goto("/demo/meetings/new");
    await page.getByLabel("Notes file").setInputFiles({ name, mimeType: "application/octet-stream", buffer });
    await expect(page.getByLabel("Notes or transcript")).toHaveValue("Rahul will send the budget by Friday.");
    await expect(page.getByLabel("Meeting title")).toHaveValue("Budget call");
  });
