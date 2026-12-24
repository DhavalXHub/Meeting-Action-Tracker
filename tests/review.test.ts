import { test } from "node:test";
import assert from "node:assert/strict";
import { approved, BLANK, type Draft, mergeDrafts, splitDraft, undoStep, withOpenUpdate } from "../src/components/review";
import { makeTask } from "./factories";

const draft = (key: string, more: Partial<Draft> = {}): Draft => ({ ...BLANK, key, title: key, ...more });
const [a, b, c] = ["a", "b", "c"].map((k) => draft(k));
const titles = (list: Draft[]) => list.map((d) => d.title);

test("undo brings a removed task back to its place and keeps every later edit", () => {
  const before = [a, b, c];
  const after = [a, c];
  const now = [{ ...a, title: "A changed" }, c, draft("d")];
  assert.deepEqual(titles(undoStep(now, before, after)), ["A changed", "b", "c", "d"]);
  assert.deepEqual(titles(undoStep([c], [a, b, c], [b, c])), ["a", "c"]); // b was removed later and stays removed
  assert.deepEqual(titles(undoStep(before, before, after)), ["a", "b", "c"]); // undone twice
});

test("undo takes a split and a merge apart again", () => {
  const long = draft("x", { title: "Book the hall and order lunch" });
  const split = [a, ...splitDraft(long), b];
  assert.deepEqual(titles(split), ["a", "Book the hall", "Order lunch", "b"]);
  assert.deepEqual(titles(undoStep([...split, c], [a, long, b], split)), ["a", long.title, "b", "c"]);
  const merged = [mergeDrafts([a, b]), c];
  assert.deepEqual(titles(undoStep(merged, [a, b, c], merged)), ["a", "b", "c"]);
});

test("a task that was finished or deleted meanwhile is added as a new one", () => {
  const review = { possible: [], engine: "rule-based" as const, extracted_by: "", summary: "", items: [], drafts: [draft("a", { update_id: "1" })] };
  const saved = (tasks: Parameters<typeof withOpenUpdate>[1]) => approved(review, [], tasks).tasks[0].update_id;
  assert.equal(saved([makeTask()]), "1");
  assert.equal(saved([makeTask({ status: "completed" })]), null);
  assert.equal(saved([]), null);
});
