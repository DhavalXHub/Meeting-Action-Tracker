import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAgenda, filterTasks, finishedFigures, groupByDue, seriesKey, todayIso, weeklyTrend } from "../src/lib/tasks";
import type { Task } from "../src/lib/types";
import { makeItem, makeMeeting, makeTask } from "./factories";

const TODAY = "2026-12-16";
const task = (id: string, over: Partial<Task> = {}) => makeTask({ id, title: id, owner_id: "rahul", deadline: "2026-12-20", ...over });
const meeting = (id: string, title: string, meeting_date: string) => makeMeeting({ id, title, meeting_date });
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
    task("stuck", { status: "blocked", blocked_reason: "No access" }), task("own", { meeting_id: null }),
    task("new-done", { status: "completed", updated_at: "2026-12-15T10:00:00Z" }), task("old-done", { status: "completed", updated_at: "2026-12-08T10:00:00Z" }),
  ];
  const items = [makeItem({ id: "open" }), makeItem({ id: "answered", answer: "Asha" }), makeItem({ id: "decided", kind: "decision" }), makeItem({ id: "other", meeting_id: "m3" })];
  const a = buildAgenda({ meetings, tasks, items }, { series: "weekly sync" }, TODAY);
  assert.equal(a.lastMeeting, "2026-12-14");
  assert.deepEqual([ids(a.overdue), ids(a.blocked), ids(a.unclear), ids(a.open), ids(a.finished)], [["late"], ["stuck"], ["no-date"], ["fine"], ["new-done"]]);
  assert.deepEqual(a.questions.map((q) => q.id), ["open"]);
  assert.ok(ids(buildAgenda({ meetings, tasks, items }, {}, TODAY).open).includes("own"));
  assert.deepEqual(ids(buildAgenda({ meetings, tasks, items }, { person: "rahul" }, TODAY).overdue), []);
});

test("figures use only tasks whose finishing time is known", () => {
  const done = (created: string, finished: string | null, deadline: string | null) => task("x", { status: "completed", created_at: `${created}T06:00:00Z`, completed_at: finished && `${finished}T06:00:00Z`, deadline });
  assert.deepEqual(finishedFigures([done("2026-12-01", "2026-12-03", "2026-12-03"), done("2026-12-01", "2026-12-11", "2026-12-05"), done("2026-12-01", "2026-12-04", null), done("2026-11-01", null, "2026-11-02"), task("open")]), { dated: 2, onTime: 1, typicalDays: 3 });
  assert.deepEqual(finishedFigures([]), { dated: 0, onTime: 0, typicalDays: null });
});

test("the weekly trend counts from Monday to Sunday", () => {
  const at = (day: string) => `${day}T06:00:00Z`;
  const trend = weeklyTrend([task("a", { created_at: at("2026-12-14") }), task("b", { created_at: at("2026-12-13"), completed_at: at("2026-12-16"), status: "completed" }), task("c", { created_at: at("2020-01-01") })], TODAY, 2);
  assert.deepEqual(trend, [{ start: "2026-12-07", added: 1, finished: 0 }, { start: "2026-12-14", added: 1, finished: 1 }]);
});

test("today is the user's date, not the UTC date", () => {
  const now = new Date("2026-12-16T20:00:00Z");
  now.getTimezoneOffset = () => -330; // India
  assert.equal(todayIso(now), "2026-12-17");
});
