import { test, mock } from "node:test";
import assert from "node:assert/strict";
import "./server-only-stub";

test("model output parsing and post-processing", async () => {
  const { postProcess } = await import("../src/lib/checks");
  const { parseModelOutput, extractTasks } = await import("../src/lib/extract");
  assert.throws(() => parseModelOutput(""), /empty/);
  assert.throws(() => parseModelOutput("not json"), /malformed/);
  assert.throws(() => parseModelOutput('{"items":[]}'), /structure/);
  const notes = "Rahul will ship it by Friday.";
  const tasks = parseModelOutput('```json\n{"tasks":[{"title":"Ship it","owner_name":"Rahul","deadline":"2026-12-18","priority":"high","source_context":"Rahul will ship it"},{"title":"ship it!","owner_name":"Bob"},{"title":"Invented","owner_name":"Zed","deadline_text":"next week"}]}\n```');
  const out = postProcess(tasks, notes, "2026-12-16");
  assert.equal(out.length, 2, "duplicate removed");
  assert.equal(out[0].owner_name, "Rahul");
  assert.deepEqual(out[0].flags, []);
  assert.equal(out[1].owner_name, null, "hallucinated owner removed");
  assert.deepEqual(out[1].flags, ["missing_owner", "ambiguous_deadline", "source_not_found"]);

  // Bad AI key -> falls back to rule-based parser with a warning.
  process.env.GEMINI_API_KEY = "invalid";
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response("{}", { status: 500 }));
  const r = await extractTasks(notes, "2026-12-16");
  assert.equal(r.engine, "rule-based");
  assert.match(r.warning ?? "", /HTTP 500/);
  assert.equal(r.tasks.length, 1);
  fetchMock.mock.restore();
  delete process.env.GEMINI_API_KEY;
});
