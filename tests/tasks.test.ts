import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAgenda, filterTasks, groupByDue, seriesKey, todayIso } from "../src/lib/tasks";
import type { Meeting, Task } from "../src/lib/types";

const TODAY = "2026-12-16";
const task = (id: string, over: Partial<Task> = {}): Task => ({
  id, meeting_id: "m1", title: id, description: "", owner_id: "rahul", owner_name: null, deadline: "2026-12-20", priority: "medium",
  status: "pending", source_context: "", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...over,
});
const meeting = (id: string, title: string, meeting_date: string): Meeting => ({ id, title, meeting_date, created_by: null, created_at: "" });
const ids = (list: Task[]) => list.map((t) => t.id);

test("tasks are grouped by when they are due", () => {
  const groups = groupByDue([
    task("later", { deadline: "2026-12-24" }), task("week", { deadline: "2026-12-23" }), task("today", { deadline: TODAY }),
    task("late", { deadline: "2026-12-15" }), task("none", { deadline: null }), task("done", { deadline: "2026-12-01", status: "completed" }),
  ], TODAY);
  assert.deepEqual(groups.map(([g, l]) => [g, ids(l)]), [["overdue", ["late"]], ["today", ["today"]], ["week", ["week"]], ["later", ["later"]], ["none", ["none"]], ["done", ["done"]]]);
});

test("filters combine", () => {
  const list = [task("a", { title: "Send budget" }), task("b", { owner_id: null }), task("c", { status: "completed" }), task("d", { deadline: "2026-12-01" })];
  assert.deepEqual(ids(filterTasks(list, { q: "BUDGET" }, TODAY)), ["a"]);
  assert.deepEqual(ids(filterTasks(list, { owner: "none" }, TODAY)), ["b"]);
  assert.deepEqual(ids(filterTasks(list, { status: "open", owner: "rahul" }, TODAY)), ["a", "d"]);
  assert.deepEqual(ids(filterTasks(list, { due: "overdue" }, TODAY)), ["d"]);
});

test("meetings that differ only by date belong to one series", () => {
  assert.equal(seriesKey("Weekly sync 12 Dec"), seriesKey("Weekly sync, 19 December"));
  assert.notEqual(seriesKey("Weekly sync"), seriesKey("Design review"));
  assert.notEqual(seriesKey("2026"), "");
});

test("the agenda lists each open task once and finished work since the last meeting", () => {
  const meetings = [meeting("m1", "Weekly sync 7 Dec", "2026-12-07"), meeting("m2", "Weekly sync 14 Dec", "2026-12-14"), meeting("m3", "Other", "2026-12-15")];
  const tasks = [
    task("late", { deadline: "2026-12-10", owner_id: null }), task("no-date", { deadline: null }), task("fine", { meeting_id: "m2" }), task("elsewhere", { meeting_id: "m3" }),
    task("new-done", { status: "completed", updated_at: "2026-12-15T10:00:00Z" }), task("old-done", { status: "completed", updated_at: "2026-12-08T10:00:00Z" }),
  ];
  const a = buildAgenda(meetings, tasks, { series: "weekly sync" }, TODAY);
  assert.equal(a.lastMeeting, "2026-12-14");
  assert.deepEqual([ids(a.overdue), ids(a.unclear), ids(a.open), ids(a.finished)], [["late"], ["no-date"], ["fine"], ["new-done"]]);
  assert.deepEqual(ids(buildAgenda(meetings, tasks, { person: "rahul" }, TODAY).overdue), []);
});

test("today is the user's date, not the UTC date", () => {
  const now = new Date("2026-12-16T20:00:00Z");
  now.getTimezoneOffset = () => -330; // India
  assert.equal(todayIso(now), "2026-12-17");
});
