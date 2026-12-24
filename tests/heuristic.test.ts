import { test } from "node:test";
import assert from "node:assert/strict";
import { heuristicExtract } from "../src/lib/heuristic";

const MEETING = "2026-12-16";
const run = (notes: string) => heuristicExtract(notes, MEETING);

test("refusals and forecasts are not tasks", () => {
  for (const s of [
    "Priya will not attend the demo.",
    "Rahul won't be able to join.",
    "We should not change the pricing.",
    "Sales will grow next quarter.",
    "Costs will increase in January.",
  ])
    assert.deepEqual(run(s), [], s);
});

test("two owners are both kept", () => {
  const [t] = run("Rahul and Priya will prepare slides by Friday.");
  assert.equal(t.owner_name, "Rahul and Priya");
  assert.equal(t.deadline, "2026-12-18");
});

test("lower-case names are recognised", () => {
  assert.equal(run("rahul will fix the login bug")[0].owner_name, "Rahul");
});

test("reported speech keeps the speaker as the owner", () => {
  const [t] = run("Rahul said he will call the client.");
  assert.equal(t.owner_name, "Rahul");
  assert.equal(t.title, "Call the client");
});

test("a team is a group, not a person", () => {
  const [t] = run("The design team should review the UI next week.");
  assert.equal(t.owner_name, null);
  assert.equal(t.owner_group, "design team");
  assert.equal(run("marketing should draft the post")[0].owner_name, null);
});

test("urgency markers stay out of the title", () => {
  assert.equal(run("Action: Alex to update the API docs by tomorrow (urgent).")[0].title, "Update the API docs");
});

test("the deadline is removed from the title, even at the end of a sentence", () => {
  for (const when of ["by Friday 25 December.", "by Dec. 25, 2026.", "by 25/12/2026.", "in 9 days."]) {
    const [t] = run(`Rahul will write the checklist ${when}`);
    assert.deepEqual([t.title, t.deadline], ["Write the checklist", "2026-12-25"], when);
  }
});
