import { test } from "node:test";
import assert from "node:assert/strict";
import { recapText, tasksToCsv, tasksToIcs } from "../src/lib/export";
import type { Task } from "../src/lib/types";
import { makeItem, makeMeeting, makeTask } from "./factories";

const task = (over: Partial<Task>) => makeTask({ deadline: "2026-12-31", priority: "high", ...over });

test("CSV quotes text and disarms formulas", () => {
  const csv = tasksToCsv([task({ title: '=HYPERLINK("http://x")', description: 'a "b", c' })], () => "+91", () => "Sync");
  const row = csv.split("\r\n")[1];
  assert.ok(row.startsWith(`"'=HYPERLINK(""http://x"")","a ""b"", c","'+91"`), row);
});

test("calendar entries are all-day, escaped, folded and leave out finished tasks", () => {
  const ics = tasksToIcs([task({ title: "Plan; review, ship" }), task({ id: "2", title: "ભ".repeat(60) }), task({ id: "3", status: "completed" }), task({ id: "4", deadline: null })], () => "Sync", new Date("2026-12-16T10:00:00Z"));
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 2);
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101"));
  assert.ok(ics.includes("SUMMARY:Plan\\; review\\, ship"));
  assert.ok(ics.includes("DTSTAMP:20261216T100000Z"));
  assert.ok(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75));
});

test("a recap holds the summary, decisions, tasks and unanswered questions, but never the notes", () => {
  const meeting = { ...makeMeeting({ summary: "Short call." }), original_notes: "SECRET" };
  const items = [makeItem({ kind: "decision", body: "Launch in March" }), makeItem({ body: "Who hosts?" }), makeItem({ body: "Which day?", answer: "Monday" })];
  const text = recapText(meeting, items, [task({}), task({ status: "completed", deadline: null })], () => "Rahul", (d) => d);
  assert.equal(text, "Sync, 2026-12-16\n\nShort call.\n\nDecisions\n- Launch in March\n\nTasks\n1. Send budget (Rahul, due 2026-12-31)\n2. [done] Send budget (Rahul, no deadline)\n\nOpen questions\n- Who hosts?");
  assert.equal(recapText(makeMeeting(), [], [], () => "", (d) => d), "Sync, 2026-12-16\n\nNo tasks.");
});
