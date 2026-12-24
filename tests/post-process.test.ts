import "./server-only-stub";
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import type { Task } from "../src/lib/types";
import { locateSource, postProcess, similarOpenTask } from "../src/lib/checks";
import { extractFromNotes } from "../src/lib/extract";
import type { ExtractedTask } from "../src/lib/types";

const MEETING = "2026-12-16";
const task = (over: Partial<ExtractedTask>): ExtractedTask => ({
  title: "Send report", description: "", owner_name: null, owner_group: null, deadline: null, deadline_text: null,
  priority: "medium", source_context: "", flags: [], ...over,
});

test("the same title for two people stays two tasks", () => {
  const notes = "Rahul will send report. Priya will send report.";
  const out = postProcess([
    task({ owner_name: "Rahul", source_context: "Rahul will send report." }),
    task({ owner_name: "Priya", source_context: "Priya will send report." }),
    task({ owner_name: "Priya", source_context: "Priya will send report." }),
  ], notes, MEETING);
  assert.deepEqual(out.map((t) => t.owner_name), ["Rahul", "Priya"]);
});

test("an owner must appear as a whole word", () => {
  assert.equal(postProcess([task({ owner_name: "Al" })], "We also need the report", MEETING)[0].owner_name, null);
  assert.equal(postProcess([task({ owner_name: "Al" })], "Al sends the report", MEETING)[0].owner_name, "Al");
});

test("a source that is not in the notes is flagged; spacing and punctuation do not matter", () => {
  const notes = "Rahul   will send\nthe report, by Friday!";
  assert.ok(postProcess([task({ source_context: "Never said this" })], notes, MEETING)[0].flags.includes("source_not_found"));
  assert.ok(postProcess([task({ source_context: "" })], notes, MEETING)[0].flags.includes("source_not_found"));
  assert.ok(!postProcess([task({ source_context: "Rahul will send the report by Friday." })], notes, MEETING)[0].flags.includes("source_not_found"));
});

test("code decides the date, and a disagreement with the AI is flagged", () => {
  const notes = "Send report by Friday";
  const [wrong] = postProcess([task({ deadline: "2026-12-19", deadline_text: "by Friday", source_context: notes })], notes, MEETING);
  assert.equal(wrong.deadline, "2026-12-18");
  assert.ok(wrong.flags.includes("check_deadline"));
  const [right] = postProcess([task({ deadline: "2026-12-18", deadline_text: "by Friday", source_context: notes })], notes, MEETING);
  assert.ok(!right.flags.includes("check_deadline"));
  const [vague] = postProcess([task({ deadline: "2026-12-23", deadline_text: "next week" })], "next week", MEETING);
  assert.equal(vague.deadline, null);
  assert.ok(vague.flags.includes("ambiguous_deadline"));
  const [unread] = postProcess([task({ deadline: "2026-12-24", deadline_text: "Christmas Eve" })], "Christmas Eve", MEETING);
  assert.equal(unread.deadline, "2026-12-24");
  assert.ok(unread.flags.includes("check_deadline"));
});

test("a task the AI skipped is offered as a possible task, never lost silently", async () => {
  process.env.GEMINI_API_KEY = "test";
  const reply = { tasks: [{ title: "Complete payment integration", owner_name: "Rahul", deadline_text: "by Friday", deadline: "2026-12-18", source_context: "Rahul will complete payment integration by Friday." }] };
  const fetchMock = mock.method(globalThis, "fetch", async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }));
  try {
    const r = await extractFromNotes("Rahul will complete payment integration by Friday.\nThe design team should review the UI next week.", MEETING);
    assert.equal(r.engine, "gemini");
    assert.equal(r.tasks.length, 1);
    assert.deepEqual(r.possible.map((t) => t.title), ["Review the UI"]);
  } finally {
    fetchMock.mock.restore();
    delete process.env.GEMINI_API_KEY;
  }
});

test("a source is found in the notes with its closing punctuation, whatever the spacing", () => {
  const notes = "Hi.\nAlex to update   the API docs (urgent). Then lunch.";
  const at = locateSource(notes, "alex to update the API docs (urgent)")!;
  assert.equal(notes.slice(at.start, at.end), "Alex to update   the API docs (urgent).");
  assert.equal(locateSource(notes, "Alex to update the API doc"), null);
  assert.equal(locateSource(notes, " ... "), null);
});

test("similar open tasks are noticed; finished or different ones are not", () => {
  const task = (title: string, status = "pending") => ({ id: title, title, status }) as Task;
  assert.equal(similarOpenTask("Fix the mobile login bug", [task("Fix mobile login bug!")])?.id, "Fix mobile login bug!");
  assert.equal(similarOpenTask("Fix mobile login bug", [task("Fix mobile login bug", "completed")]), null);
  assert.equal(similarOpenTask("Fix the search page", [task("Fix the login page")]), null);
});

test("a description that only repeats the notes is left out", () => {
  const notes = "Priya will send the invoice by Friday. The client moved offices.";
  const task = { title: "Send the invoice", owner_name: "Priya", owner_group: null, deadline: null, deadline_text: "by Friday", priority: "medium" as const, source_context: "Priya will send the invoice by Friday.", flags: [] };
  const describe = (description: string) => postProcess([{ ...task, description }], notes, "2026-12-16")[0].description;
  assert.equal(describe("Priya will send the invoice by Friday"), "");
  assert.equal(describe("Use the client's new address."), "Use the client's new address.");
});
