import { test, mock } from "node:test";
import assert from "node:assert/strict";
import "./server-only-stub";

test("model output parsing and post-processing", async () => {
  const { postProcess } = await import("../src/lib/checks");
  const { parseModelOutput, extractFromNotes } = await import("../src/lib/extract");
  assert.throws(() => parseModelOutput(""), /empty/);
  assert.throws(() => parseModelOutput("not json"), /malformed/);
  assert.throws(() => parseModelOutput('{"items":[]}'), /structure/);
  const notes = "Rahul will ship it by Friday.";
  const { tasks } = parseModelOutput('```json\n{"tasks":[{"title":"Ship it","owner_name":"Rahul","deadline":"2026-12-18","priority":"high","source_context":"Rahul will ship it"},{"title":"ship it!","owner_name":"Bob"},{"title":"Invented","owner_name":"Zed","deadline_text":"next week"}]}\n```');
  const out = postProcess(tasks, notes, "2026-12-16");
  assert.equal(out.length, 2, "duplicate removed");
  assert.equal(out[0].owner_name, "Rahul");
  assert.deepEqual(out[0].flags, []);
  assert.equal(out[1].owner_name, null, "hallucinated owner removed");
  assert.deepEqual(out[1].flags, ["missing_owner", "ambiguous_deadline", "source_not_found"]);

  // Bad AI key -> falls back to rule-based parser with a warning.
  process.env.GEMINI_API_KEY = "invalid";
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response("{}", { status: 500 }));
  const r = await extractFromNotes(notes, "2026-12-16");
  assert.equal(r.engine, "rule-based");
  assert.match(r.warning ?? "", /failed \(500\)/);
  assert.equal(r.tasks.length, 1);
  fetchMock.mock.restore();
  delete process.env.GEMINI_API_KEY;
});

test("decisions and questions are checked against the notes, and repeats are dropped", async () => {
  const { postProcessItems } = await import("../src/lib/checks");
  const { parseModelOutput } = await import("../src/lib/extract");
  const said = { text: "Launch in March", source_context: "We agreed to launch in March" };
  const { items, summary } = parseModelOutput(JSON.stringify({ tasks: [], decisions: [said, said, { text: "Hire ten people", source_context: "Never said" }], questions: [{ text: "Who hosts?", source_context: "Who hosts?" }], summary: "Short." }));
  const checked = postProcessItems(items, "We agreed to launch in March. Who hosts?");
  assert.deepEqual(checked.map((i) => [i.kind, i.body, i.in_notes]), [["decision", "Launch in March", true], ["decision", "Hire ten people", false], ["question", "Who hosts?", true]]);
  assert.equal(summary, "Short.");
});

test("Groq answers when Gemini's limit is used up", async () => {
  const { extractFromNotes } = await import("../src/lib/extract");
  Object.assign(process.env, { GEMINI_API_KEY: "test", GROQ_API_KEY: "test" });
  const asked: string[] = [];
  const notes = "Rahul will send the report by Friday.";
  const fetchMock = mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(new URL(url).host);
    if (url.includes("googleapis")) return new Response("{}", { status: 429 });
    return Response.json({ choices: [{ message: { content: JSON.stringify({ tasks: [{ title: "Send the report", owner_name: "Rahul", deadline_text: "by Friday", source_context: notes }], decisions: [], questions: [], summary: "" }) } }] });
  });
  const result = await extractFromNotes(notes, "2026-12-16");
  assert.deepEqual([asked, result.engine, result.tasks[0].deadline, result.warning], [["generativelanguage.googleapis.com", "api.groq.com"], "groq", "2026-12-18", undefined]);
  // Past our own limit, no AI is asked at all.
  asked.length = 0;
  const limited = await extractFromNotes(notes, "2026-12-16", true, "Limit reached.");
  assert.deepEqual([asked, limited.engine], [[], "rule-based"]);
  fetchMock.mock.restore();
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
});

test("one busy reply from the AI is retried; a second one falls back to the rules", async () => {
  const { extractFromNotes } = await import("../src/lib/extract");
  process.env.GEMINI_API_KEY = "test";
  const notes = "Rahul will send the report by Friday.";
  const task = { title: "Send the report", owner_name: "Rahul", owner_group: null, deadline: "2026-12-18", deadline_text: "by Friday", priority: "medium", source_context: notes };
  const answer = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ tasks: [task] }) }] } }] });
  for (const [replies, engine] of [
    [[503, 200], "gemini"],
    [[503, 503], "rule-based"],
  ] as const) {
    let call = 0;
    const fetchMock = mock.method(globalThis, "fetch", async () => (replies[call++] === 200 ? answer() : new Response("{}", { status: 503 })));
    const result = await extractFromNotes(notes, "2026-12-16");
    fetchMock.mock.restore();
    assert.deepEqual([result.engine, call, result.tasks[0].deadline], [engine, 2, "2026-12-18"]);
  }
  delete process.env.GEMINI_API_KEY;
});

test("services that never answer cannot use up the time the rules need", async () => {
  const { extractFromNotes } = await import("../src/lib/extract");
  Object.assign(process.env, { GEMINI_API_KEY: "test", GROQ_API_KEY: "test" });
  // Time runs a thousand times faster here: 45 seconds become 45 milliseconds.
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const clock = mock.method(AbortSignal, "timeout", (ms: number) => timeout(ms / 1_000));
  let asked = 0;
  const fetchMock = mock.method(globalThis, "fetch", (_: string, { signal }: { signal: AbortSignal }) => {
    asked++;
    return new Promise((_resolve, reject) => {
      const alive = setTimeout(() => undefined, 5_000);
      signal.addEventListener("abort", () => (clearTimeout(alive), reject(signal.reason)));
    });
  });
  const start = performance.now();
  const result = await extractFromNotes("Rahul will send the report by Friday.", "2026-12-16");
  assert.deepEqual([asked, result.engine, result.tasks.length], [2, "rule-based", 1]);
  assert.match(result.warning ?? "", /took too long/);
  assert.deepEqual(clock.mock.calls.map((c) => c.arguments[0]).sort(), [25_000, 25_000, 45_000]);
  assert.ok(performance.now() - start < 1_000);
  fetchMock.mock.restore();
  clock.mock.restore();
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
});
