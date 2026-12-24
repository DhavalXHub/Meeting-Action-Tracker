import { test } from "node:test";
import assert from "node:assert/strict";
import { inOrder, newestFirst } from "../src/lib/order";

const wait = () => new Promise((next) => setImmediate(next));
function later<T>() {
  let give!: (value: T) => void;
  return { promise: new Promise<T>((resolve) => (give = resolve)), give };
}

test("jobs run one after another, also after a failed one", async () => {
  const run = inOrder();
  const slow = later<void>();
  const log: string[] = [];
  const first = run(() => slow.promise.then(() => log.push("save")));
  const second = run(async () => void log.push("delete"));
  await wait();
  assert.deepEqual(log, []);
  slow.give();
  await Promise.all([first, second]);
  assert.deepEqual(log, ["save", "delete"]);
  await assert.rejects(run(() => Promise.reject(new Error("offline"))));
  assert.equal(await run(async () => "still works"), "still works");
});

test("an answer read before a change is not shown", async () => {
  const answers = [later<string>(), later<string>()];
  let asked = 0;
  const loader = newestFirst(() => answers[asked++].promise);
  const shown: string[] = [];
  const done = loader.refresh((x) => shown.push(x));
  await wait();
  void loader.track(Promise.resolve());
  answers[0].give("open");
  await wait();
  assert.deepEqual([shown, asked], [[], 2]);
  answers[1].give("completed");
  assert.equal(await done, "completed");
  assert.deepEqual(shown, ["completed"]);
});

test("loading waits for a change on its way, and carries on when it fails", async () => {
  let asked = 0;
  const loader = newestFirst(async () => ++asked);
  const change = later<void>();
  void loader.track(change.promise);
  const done = loader.refresh(() => undefined);
  await wait();
  assert.equal(asked, 0);
  change.give();
  await done;
  await assert.rejects(loader.track(Promise.reject(new Error("offline"))));
  assert.equal(await loader.refresh(() => undefined), 2);
});

test("of two loads, the one that started last is shown", async () => {
  const answers = [later<string>(), later<string>()];
  let asked = 0;
  const loader = newestFirst(() => answers[asked++].promise);
  const shown: string[] = [];
  const both = [loader.refresh((x) => shown.push(x)), loader.refresh((x) => shown.push(x))];
  await wait();
  answers[1].give("new");
  await wait();
  answers[0].give("old");
  await Promise.all(both);
  assert.deepEqual(shown, ["new"]);
});
