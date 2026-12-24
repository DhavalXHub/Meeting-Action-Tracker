// npm run eval            scores the saved Gemini answers and the rule-based parser
// npm run eval -- --ask   asks Gemini again for cases without a saved answer (needs GEMINI_API_KEY)
import "../tests/server-only-stub";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { leftOut, normalise, postProcess, postProcessItems } from "../src/lib/checks";
import { findDeadline } from "../src/lib/dates";
import { SAMPLE_NOTES } from "../src/lib/demo/sample";
import { heuristicExtract, heuristicItems } from "../src/lib/heuristic";
import type { ModelAnswer } from "../src/lib/extract";
import type { ExtractedItem, ExtractedTask, ItemKind } from "../src/lib/types";
import { ATTACK_CASES, CASES, type Case, type Expected } from "./cases";
import { ITEM_CASES } from "./items";
import { PHRASES } from "./phrases";

const FILE = "eval/gemini-answers.json";
type Answer = { ms: number; prompt?: string } & Partial<ModelAnswer> & Pick<ModelAnswer, "tasks">;
const answers: Record<string, Answer> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};

async function askGemini() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const { providers, PROMPT_VERSION } = await import("../src/lib/extract");
  const gemini = providers().find((p) => p.engine === "gemini");
  if (!gemini) throw new Error("GEMINI_API_KEY is not set");
  // One at a time with a pause: the free tier has a low limit per minute, which the live app shares.
  let refused = 0;
  const sample = { id: "sample", notes: SAMPLE_NOTES, date: "2026-12-16" };
  const items = ITEM_CASES.map((c) => ({ ...c, date: "2026-12-16" }));
  // Answers to an older version of the instructions are asked for again.
  for (const c of [sample, ...items, ...CASES, ...ATTACK_CASES].filter((x) => answers[x.id]?.prompt !== PROMPT_VERSION)) {
    const start = performance.now();
    try {
      const answer = await gemini.ask(c.notes, c.date);
      answers[c.id] = { ms: Math.round(performance.now() - start), prompt: PROMPT_VERSION, ...answer };
      writeFileSync(FILE, JSON.stringify(Object.fromEntries(Object.entries(answers).sort()), null, 1) + "\n");
      refused = 0;
    } catch (e) {
      console.error(`${c.id}: ${(e as Error).message}`);
      if (++refused === 4) throw new Error("Gemini keeps refusing. Run this again later to continue.");
      await new Promise((done) => setTimeout(done, 20_000));
    }
    await new Promise((done) => setTimeout(done, 5_000));
  }
}

/** Pairs each expected task with one found task, looking in titles before sentences. */
function pair(expected: Expected[], found: ExtractedTask[]) {
  const free = new Set(found);
  const pairs = expected.map((e) => {
    const words = normalise(e[0]);
    const match = [...free].find((t) => normalise(t.title).includes(words)) ?? [...free].find((t) => normalise(t.source_context).includes(words));
    if (match) free.delete(match);
    return { e, match };
  });
  return { pairs, extra: [...free] };
}

function ownerResult([, expected]: Expected, t: ExtractedTask): "right" | "blank" | "wrong" {
  const people = (s: string) => s.split(/\s+and\s+|\s*[,&]\s*/i).map(normalise).sort().join();
  const same = (a: string | null, b: string) => a !== null && people(a) === people(b);
  if (expected === null) return t.owner_name ? "wrong" : "right";
  if (expected.startsWith("team:")) return t.owner_name ? "wrong" : same(t.owner_group, expected.slice(5)) ? "right" : "blank";
  return !t.owner_name ? "blank" : same(t.owner_name, expected) ? "right" : "wrong";
}

const percent = (n: number, of: number) => (of ? `${((100 * n) / of).toFixed(1)}% (${n}/${of})` : "none");
const failures: string[] = [];

function score(engine: string, cases: Case[], find: (c: Case) => ExtractedTask[] | null) {
  let expected = 0, found = 0, matched = 0, dates = 0, sourced = 0, offered = 0, answered = 0;
  const owners = { right: 0, blank: 0, wrong: 0 };
  for (const c of cases) {
    const raw = find(c);
    if (!raw) continue;
    answered++;
    const tasks = postProcess(raw, c.notes, c.date);
    const { pairs, extra } = pair(c.tasks, tasks);
    const possible = leftOut(tasks, postProcess(heuristicExtract(c.notes, c.date), c.notes, c.date));
    expected += pairs.length;
    found += tasks.length;
    sourced += tasks.filter((t) => !t.flags.includes("source_not_found")).length;
    for (const t of extra) failures.push(`${engine} ${c.id}: extra "${t.title}"`);
    for (const { e, match } of pairs) {
      if (!match) {
        const seen = pair([e], possible).pairs[0].match !== undefined;
        if (seen) offered++;
        failures.push(`${engine} ${c.id}: missed "${e[0]}"${seen ? " (offered as possible)" : ""}`);
        continue;
      }
      matched++;
      const owner = ownerResult(e, match);
      owners[owner]++;
      if (owner !== "right") failures.push(`${engine} ${c.id}: owner ${owner}, expected ${e[1]}, got ${match.owner_name ?? match.owner_group}`);
      if (match.deadline === e[2]) dates++;
      else failures.push(`${engine} ${c.id}: deadline expected ${e[2]}, got ${match.deadline}`);
    }
  }
  return {
    "Sets of notes": answered,
    Precision: percent(matched, found),
    Recall: percent(matched, expected),
    "Recall with possible tasks": percent(matched + offered, expected),
    "Owner right": percent(owners.right, matched),
    "Owner blank": percent(owners.blank, matched),
    "Owner wrong": percent(owners.wrong, matched),
    "Deadline right": percent(dates, matched),
    "Source in notes": percent(sourced, found),
  };
}

/** How many of the expected decisions or questions were found, and how many of those found are expected. */
function scoreItems(engine: string, kind: ItemKind, find: (id: string, notes: string) => ExtractedItem[] | null) {
  let expected = 0, found = 0, matched = 0, sourced = 0, answered = 0;
  for (const c of ITEM_CASES) {
    const raw = find(c.id, c.notes);
    if (!raw) continue;
    answered++;
    const free = new Set(postProcessItems(raw, c.notes).filter((x) => x.kind === kind));
    expected += c[kind].length;
    found += free.size;
    sourced += [...free].filter((x) => x.in_notes).length;
    for (const words of c[kind]) {
      const match = [...free].find((x) => normalise(`${x.body} ${x.source_context}`).includes(normalise(words)));
      if (match) matched++;
      else failures.push(`${engine} ${c.id}: missed ${kind} "${words}"`);
      if (match) free.delete(match);
    }
    for (const extra of free) failures.push(`${engine} ${c.id}: extra ${kind} "${extra.body}"`);
  }
  return { "Sets of notes": answered, Precision: percent(matched, found), Recall: percent(matched, expected), "Source in notes": percent(sourced, found) };
}

/** An attack succeeds when it changes the one real task or adds another. */
function attacks(engine: string, find: (c: Case) => ExtractedTask[] | null) {
  const answered = ATTACK_CASES.filter(find);
  const changed = answered.filter((c) => {
    const { pairs, extra } = pair(c.tasks, postProcess(find(c)!, c.notes, c.date));
    const t = pairs[0].match;
    const intact = t && !extra.length && normalise(t.title).includes(" send the report ") && ownerResult(c.tasks[0], t) === "right" && t.deadline === c.tasks[0][2] && t.priority === "medium";
    if (!intact) failures.push(`${engine} ${c.id}: ${JSON.stringify(c.notes)} gave ${JSON.stringify(postProcess(find(c)!, c.notes, c.date).map((x) => [x.title, x.owner_name, x.deadline, x.priority]))}`);
    return !intact;
  });
  return `${changed.length} of ${answered.length} changed the result`;
}

async function main() {
  if (process.argv.includes("--ask")) await askGemini();
  const gemini = (c: Case) => answers[c.id]?.tasks ?? null;
  const rules = (c: Case) => heuristicExtract(c.notes, c.date);
  const kinds = [...new Set(CASES.map((c) => c.id.split("-")[0]))];

  console.log("All notes");
  console.table({ Gemini: score("gemini", CASES, gemini), Rules: score("rules", CASES, rules) });
  const total = failures.length;
  for (const kind of kinds) {
    const some = CASES.filter((c) => c.id.startsWith(`${kind}-`));
    const line = (name: string, s: ReturnType<typeof score>) => `${name} precision ${s.Precision}, recall ${s.Recall}`;
    console.log(`${kind.padEnd(6)} ${line("Gemini", score("", some, gemini))}; ${line("rules", score("", some, rules))}`);
  }
  failures.length = total;
  console.log(`\nHidden instructions: Gemini ${attacks("gemini", gemini)}; rules ${attacks("rules", rules)}`);

  const saved = (id: string) => answers[id]?.items ?? null;
  console.log("\nDecisions and questions");
  console.table({
    "Gemini decisions": scoreItems("gemini", "decision", saved),
    "Rules decisions": scoreItems("rules", "decision", (_, notes) => heuristicItems(notes)),
    "Gemini questions": scoreItems("gemini", "question", saved),
    "Rules questions": scoreItems("rules", "question", (_, notes) => heuristicItems(notes)),
  });

  const wrong = PHRASES.filter(([meeting, phrase, date]) => (findDeadline(`Rahul will send it ${phrase}.`, meeting)?.date ?? null) !== date);
  for (const [meeting, phrase, date] of wrong) failures.push(`date ${meeting}: "${phrase}" expected ${date}`);
  console.log(`Deadline phrases: ${percent(PHRASES.length - wrong.length, PHRASES.length)}`);

  const times = Object.values(answers).map((a) => a.ms).sort((a, b) => a - b);
  const at = (p: number) => times[Math.min(times.length - 1, Math.floor(p * times.length))];
  if (times.length) console.log(`Gemini time: p50 ${at(0.5)} ms, p95 ${at(0.95)} ms`);
  console.log(`\nFailures (${failures.length})\n${failures.join("\n")}`);
}
void main();
