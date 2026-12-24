import { test } from "node:test";
import assert from "node:assert/strict";
import { SaveMeetingSchema, TaskPatchSchema, ExtractRequestSchema } from "../src/lib/schemas";

const uuid = "00000000-0000-4000-8000-0000000000b1";

test("task patch rejects unknown or privileged fields (no mass assignment)", () => {
  for (const bad of [{ role: "admin" }, { id: uuid }, { meeting_id: uuid }, { created_at: "2020-01-01" }, { workspace_id: uuid }, { date_changes: 0 }, { completed_at: null }, { accepted_at: "2020-01-01" }, { status: "done" }, { owner_id: "not-a-uuid" }, { deadline: "tomorrow" }]) {
    assert.equal(TaskPatchSchema.safeParse(bad).success, false, JSON.stringify(bad));
  }
});

test("task patch accepts valid partial edits, assignment and unassignment", () => {
  assert.ok(TaskPatchSchema.safeParse({ status: "in_progress" }).success);
  assert.ok(TaskPatchSchema.safeParse({ owner_id: uuid, owner_name: null, priority: "high", deadline: "2026-12-20" }).success);
  assert.ok(TaskPatchSchema.safeParse({ owner_id: null, deadline: null }).success);
});

test("a blocked task needs a reason", () => {
  assert.equal(TaskPatchSchema.safeParse({ status: "blocked" }).success, false);
  assert.equal(TaskPatchSchema.safeParse({ status: "blocked", blocked_reason: "  " }).success, false);
  assert.ok(TaskPatchSchema.safeParse({ status: "blocked", blocked_reason: "Waiting for access" }).success);
});

test("save-meeting requires a title and valid tasks, allows none, and caps task count", () => {
  const task = { title: "Send budget", description: "", owner_id: uuid, owner_name: null, deadline: "2026-12-18", priority: "high", source_context: "" };
  const ok = { id: uuid, title: "Weekly sync", meeting_date: "2026-12-14", summary: "", notes_access: "admins", people: [], original_notes: "notes", tasks: [task], items: [] };
  assert.ok(SaveMeetingSchema.safeParse(ok).success);
  assert.ok(SaveMeetingSchema.safeParse({ ...ok, tasks: [] }).success); // a meeting can end without action items
  assert.equal(SaveMeetingSchema.safeParse({ ...ok, title: "  " }).success, false);
  assert.equal(SaveMeetingSchema.safeParse({ ...ok, meeting_date: "14/12/2026" }).success, false);
  assert.equal(SaveMeetingSchema.safeParse({ ...ok, tasks: [{ ...task, priority: "urgent" }] }).success, false);
  assert.equal(SaveMeetingSchema.safeParse({ ...ok, tasks: Array(51).fill(task) }).success, false);
});

test("extract request enforces notes length and a real date", () => {
  assert.equal(ExtractRequestSchema.safeParse({ notes: "", meeting_date: "2026-12-14" }).success, false);
  assert.equal(ExtractRequestSchema.safeParse({ notes: "x".repeat(50_001), meeting_date: "2026-12-14" }).success, false);
  assert.equal(ExtractRequestSchema.safeParse({ notes: "hi", meeting_date: "2026-13-45" }).success, false);
  assert.ok(ExtractRequestSchema.safeParse({ notes: "hi", meeting_date: "2026-12-14" }).success);
});
