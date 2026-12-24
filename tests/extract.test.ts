import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicExtract, heuristicItems } from "../src/lib/heuristic";
import { findDeadline } from "../src/lib/dates";
import { LlmResponseSchema, ExtractRequestSchema, TaskPatchSchema } from "../src/lib/schemas";

// 2026-12-16 is a Wednesday.
const MEETING = "2026-12-16";

test("TEST 1: single task with owner and relative deadline", () => {
  const t = heuristicExtract("Rahul will complete payment integration by Friday.", MEETING);
  assert.equal(t.length, 1);
  assert.equal(t[0].owner_name, "Rahul");
  assert.equal(t[0].deadline, "2026-12-18");
  assert.match(t[0].title, /complete payment integration/i);
});

test("TEST 2: two tasks, second unassigned with ambiguous deadline", () => {
  const t = heuristicExtract("Priya will prepare the project presentation. The design team should review the UI next week.", MEETING);
  assert.equal(t.length, 2);
  assert.equal(t[0].owner_name, "Priya");
  assert.equal(t[1].owner_name, null);
  assert.equal(t[1].deadline, null);
  assert.equal(t[1].deadline_text, "next week");
});

test("TEST 3: discussion only yields no tasks", () => {
  assert.equal(heuristicExtract("We discussed the upcoming product launch.", MEETING).length, 0);
});

test("explicit action items and urgency", () => {
  const t = heuristicExtract("Action: Alex to update the API docs by tomorrow (urgent).", MEETING);
  assert.equal(t.length, 1);
  assert.equal(t[0].owner_name, "Alex");
  assert.equal(t[0].deadline, "2026-12-17");
  assert.equal(t[0].priority, "high");
});

test("deadline resolution", () => {
  assert.equal(findDeadline("by next Friday", MEETING)?.date, "2026-12-25");
  assert.equal(findDeadline("by Monday", MEETING)?.date, "2026-12-21");
  assert.equal(findDeadline("due Jan 5", MEETING)?.date, "2027-01-05");
  assert.equal(findDeadline("by 2026-12-30", MEETING)?.date, "2026-12-30");
  assert.equal(findDeadline("soon", MEETING)?.date, null);
});

test("the workspace decides whether 5/1 is 5 January or 1 May", () => {
  assert.equal(findDeadline("by 05/01/2027", MEETING, true)?.date, "2027-01-05");
  assert.equal(findDeadline("by 05/01/2027", MEETING, false)?.date, "2027-05-01");
  assert.equal(findDeadline("by 5/1", MEETING, false)?.date, "2027-05-01");
  assert.equal(findDeadline("by 25/12/2026", MEETING, false)?.date, null);
});

test("only decisions and questions written as such are found by the rules", () => {
  const found = heuristicItems("Decision: launch in March.\nWe agreed to hire a tester.\nOpen question: who hosts?\nIs it raining? Yes.\nThe launch could be in May.\nRahul decided nothing.");
  assert.deepEqual(found.map((i) => [i.kind, i.body]), [["decision", "Launch in March."], ["decision", "We agreed to hire a tester."], ["question", "Who hosts?"]]);
});

test("malformed LLM payloads are rejected", () => {
  assert.equal(LlmResponseSchema.safeParse({}).success, false);
  assert.equal(LlmResponseSchema.safeParse({ tasks: [{ title: "" }] }).success, false);
  const ok = LlmResponseSchema.safeParse({ tasks: [{ title: "Do X", owner_name: null, deadline: "next week", priority: "bogus" }] });
  assert.equal(ok.success, true);
  assert.equal(ok.success && ok.data.tasks[0].deadline, null); // invalid date coerced to null
  assert.equal(ok.success && ok.data.tasks[0].priority, "medium");
});

test("input validation", () => {
  assert.equal(ExtractRequestSchema.safeParse({ notes: "   ", meeting_date: MEETING }).success, false);
  assert.equal(ExtractRequestSchema.safeParse({ notes: "x", meeting_date: "12/16/2026" }).success, false);
  assert.equal(TaskPatchSchema.safeParse({ role: "admin" }).success, false); // unknown keys rejected
  assert.equal(TaskPatchSchema.safeParse({ status: "done" }).success, false);
});

test("too much text from the model is cut, and the rest of its answer is kept", () => {
  const long = "word ".repeat(1_000);
  const { tasks, decisions, summary } = LlmResponseSchema.parse({ tasks: Array(60).fill({ title: long, description: long, owner_name: "Rahul" }), decisions: [{ text: long, source_context: long }], summary: long });
  assert.deepEqual([tasks.length, tasks[0].title.length, tasks[0].owner_name, decisions[0].text.length, decisions[0].source_context.length, summary.length], [50, 300, "Rahul", 500, 1_000, 2_000]);
});
