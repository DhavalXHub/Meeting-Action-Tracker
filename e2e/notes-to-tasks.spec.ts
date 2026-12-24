import { test, expect } from "@playwright/test";

test("an admin turns notes into tasks and the owner sees theirs", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

  await page.goto("/");
  await page.getByRole("button", { name: /Demo Admin/ }).click();
  await page.getByRole("button", { name: "New meeting" }).click();
  await page.getByLabel("Meeting title").fill("Release planning");
  await page.getByLabel(/Meeting date/).fill("2026-12-16");
  await page.getByLabel(/Meeting notes/).fill(
    "Rahul will write the release checklist by Friday 25 December.\nThe design team should review the UI next week.\nPriya will not attend the demo.",
  );
  await page.getByRole("button", { name: "Extract action items" }).click();

  await expect(page.getByRole("heading", { name: "Review 2 extracted tasks" })).toBeVisible();
  await expect(page.getByLabel("Deadline").first()).toHaveValue("2026-12-25");
  await expect(page.getByText("“design team” is a group: choose one person")).toBeVisible();
  await page.getByRole("button", { name: "Approve & save" }).click();
  await expect(page.getByText("Write the release checklist", { exact: true })).toBeVisible();

  await page.getByLabel(/acting as/).selectOption({ label: "Rahul Sharma (employee)" });
  await expect(page.getByRole("heading", { name: "My tasks" })).toBeVisible();
  await expect(page.getByText("Write the release checklist", { exact: true })).toBeVisible();
  await expect(page.getByText("Review the UI")).toHaveCount(0);
  expect(problems).toEqual([]);
});
