// Deterministic rule-based extractor. Used when no LLM key is configured or the
// LLM response is unusable, and to double-check the LLM. Conservative by design:
// it prefers missing a task over inventing one.
import { findDeadline } from "./dates";
import type { ExtractedItem, ExtractedTask } from "./types";

const MODAL = /\b(will|shall|should|must|needs? to|has to|have to|is going to|are going to|to)\b/i;
const NON_ACTION = /^(we )?(discussed|talked|reviewed|noted|agreed that|decided|the team discussed|there was)\b/i;
const REFUSAL = /\b(?:won['’]t|shouldn['’]t|mustn['’]t|can['’]t|cannot|(?:will|shall|should|must|need|does|do|is|are)\s+(?:not|never))\b/i;
/** What follows "will" in a prediction: "sales will grow" is not something anyone was asked to do. */
const FORECAST = /^(?:grow|increase|decrease|rise|fall|drop|happen|remain|stay|become|cost|expire|probably|likely|(?:\w+\s+){1,2}(?:automatically|by itself)|be (?:on (?:leave|holiday|vacation)|away|out|absent|travelling|traveling|late|there|held|on \d|at|available|ready|closed|open|higher|lower|difficult|easy|better|worse))\b/i;
const NON_PERSON = new Set(["we", "i", "it", "they", "he", "she", "this", "that", "these", "those", "there", "everyone", "someone", "nobody", "somebody", "anyone", "all", "the", "you", "who", "what", "which"]);
/** Departments and things that sit where a name would. */
const GROUP = /^(?:the\s+)?((?:[\w-]+\s+){0,2}(?:team|group|department|committee)|marketing|sales|finance|engineering|design|operations|management|support|legal|hr|qa)$/i;
const THING = /^(?:the|a|an|our|their|his|her|my)\s|^(?:costs?|prices?|revenue|users?|customers?|clients?|servers?|apps?|website|project|product|meeting|launch|release|traffic|budget)$/i;
const NAME = String.raw`[\p{L}][\p{L}'’.-]*(?:\s+[\p{Lu}][\p{L}'’.-]*)?`;
const PEOPLE = new RegExp(String.raw`^${NAME}(?:(?:\s*,\s*|\s+and\s+|\s*&\s*)${NAME})*$`, "u");
const REPORTED = /^(.+?)\s+(?:said|says|mentioned|promised|agreed|confirmed)(?:\s+that)?(?:\s+(?:he|she|they|i))?$/i;

const SPEAKER = /^(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*)?([\p{Lu}][\p{L}'’.-]*(?:\s+[\p{Lu}][\p{L}'’.-]*)?):\s+/u;
const SELF = /^(?:(?:ok(?:ay)?|sure|yes|fine|great|perfect|thanks|maybe)[,.]?\s+)?(?:(?:and|so)\s+)?(?:i(?:['’]ll| will| can| shall|['’]m going to| am going to| need to| have to)|let me)\s+(?:also\s+)?/i;
const REQUEST = /^([\p{Lu}][\p{L}'’-]*),\s+(?:please|(?:can|could|will|would) you)\s+(?:please\s+)?([^?.]+)/u;

type Line = { raw: string; sentence: string; explicit: boolean };

/** Rewrites what people say about themselves, or ask of each other, as "Name will ..." so one set of rules reads both. */
function readLines(notes: string): Line[] {
  const lines: Line[] = [];
  for (const row of notes.split(/\r?\n/)) {
    if (/^\s*[-*•]?\s*\[x\]/i.test(row)) continue;
    const box = /^\s*[-*•]?\s*\[ \]\s*/;
    const checkbox = box.test(row);
    let speaker: string | null = null;
    for (const raw of splitSentences(row.replace(box, ""))) {
      const named = raw.match(SPEAKER);
      if (named && !/^(?:action|todo|decision|note|ai)\b/i.test(named[1])) speaker = named[1];
      const said = named && speaker === named[1] ? raw.slice(named[0].length) : raw;
      const asked = said.match(REQUEST);
      let sentence = raw;
      if (asked) sentence = `${asked[1]} will ${asked[2]}`;
      else if (speaker && SELF.test(said)) sentence = `${speaker} will ${said.replace(SELF, "")}`;
      else if (checkbox && speaker) sentence = `${speaker} will ${said}`;
      else if (speaker && !checkbox) sentence = said;
      lines.push({ raw, sentence, explicit: checkbox });
    }
  }
  return lines;
}

/** A full stop after a shortened month ("Dec. 25") does not end a sentence. */
const SENTENCE_BREAK = /\r?\n|(?<=[.!?;])(?<!\b(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.)\s+/i;

export function splitSentences(notes: string): string[] {
  return notes
    .split(SENTENCE_BREAK)
    .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((s) => s.length > 3);
}

function readPeople(subject: string): string | null {
  if (!PEOPLE.test(subject) || THING.test(subject)) return null;
  const names = subject.split(/\s*,\s*|\s+and\s+|\s*&\s*/i);
  if (names.some((n) => NON_PERSON.has(n.toLowerCase()) || GROUP.test(n) || THING.test(n))) return null;
  // Several lower-case words are an ordinary phrase, not a list of people.
  if (names.length === 1 && /^\p{Ll}.*\s/u.test(subject)) return null;
  return names.map((n) => n[0].toUpperCase() + n.slice(1)).join(" and ");
}

const DECISION = /^(?:decision|decided|agreed)\s*[:\-]\s*(.+)/i;
const DECIDED = /^(?:(?:we|the (?:team|group)|everyone|all)\s+)?(?:have\s+)?(?:decided|agreed)\s+(?:to|that|on|not to)\s+.+/i;
const QUESTION = /^(?:open\s+)?question\s*[:\-]\s*(.+)/i;

/** Decisions and open questions that are written as such. A question in a conversation may have been answered, so only marked ones count. */
export function heuristicItems(notes: string): ExtractedItem[] {
  return splitSentences(notes).flatMap((raw): ExtractedItem[] => {
    const decision = raw.match(DECISION)?.[1] ?? raw.match(DECIDED)?.[0];
    const question = raw.match(QUESTION)?.[1];
    const body = question ?? decision;
    if (!body) return [];
    return [{ kind: question ? "question" : "decision", body: (body[0].toUpperCase() + body.slice(1)).slice(0, 500), source_context: raw.slice(0, 1000), in_notes: true }];
  });
}

export function heuristicExtract(notes: string, meetingDate: string, dayFirst = true): ExtractedTask[] {
  const out: ExtractedTask[] = [];
  for (const line of readLines(notes)) {
    const { raw } = line;
    const sentence = line.sentence.replace(/^(action( item)?|todo|ai)\s*[:\-]\s*/i, "");
    const explicitAction = line.explicit || sentence !== line.sentence;
    if (sentence.endsWith("?")) continue;
    if (NON_ACTION.test(sentence) && !explicitAction) continue;
    if (REFUSAL.test(sentence)) continue;

    const mm = sentence.match(MODAL);
    if (!mm && !explicitAction) continue;
    // "to" alone only counts as "Name to do X" (e.g. "Rahul to send the deck").
    if (mm && mm[1].toLowerCase() === "to" && !/^[A-Z][a-z]+(?:\s+(?:and\s+)?[A-Z][a-z]+)*\s+to\s/.test(sentence) && !explicitAction) continue;

    let subject = mm ? sentence.slice(0, mm.index).trim() : "";
    let predicate = mm ? sentence.slice((mm.index ?? 0) + mm[0].length).trim() : sentence;
    if (FORECAST.test(predicate)) continue;
    subject = subject.match(REPORTED)?.[1] ?? subject;

    const group = subject.match(GROUP)?.[1] ?? null;
    let owner: string | null = null;
    const at = sentence.match(/@([A-Z][\w-]*)/);
    if (at) owner = at[1];
    else if (!group) owner = readPeople(subject) ?? sentence.match(/\b(?:assigned to|owner:?)\s+([A-Z][a-z]+)/)?.[1] ?? null;
    if (!owner && /^(we|i|you)$/i.test(subject)) subject = "";

    const dl = findDeadline(sentence, meetingDate, dayFirst);
    if (dl) {
      const re = new RegExp("\\s*\\b(by|on|before|due)?\\s*(the\\s+)?" + dl.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
      predicate = predicate.replace(re, "");
    }
    predicate = predicate
      .replace(/\s*\((?:urgent|asap|critical|high priority|low priority)\)/i, "")
      .replace(/[.!;,\s]+$/, "")
      .replace(/^(be )?(also )?/i, "");
    if (predicate.length < 3) continue;
    const title = predicate[0].toUpperCase() + predicate.slice(1);
    const lower = sentence.toLowerCase();
    const priority = /\b(urgent|asap|critical|blocker|high priority)\b/.test(lower) ? "high" : /\b(low priority|nice to have)\b/.test(lower) ? "low" : "medium";

    out.push({
      title: title.slice(0, 300),
      description: subject && !owner ? `${subject} ${mm?.[0] ?? ""} ${predicate}`.replace(/\s+/g, " ").trim() : "",
      owner_name: owner,
      owner_group: group,
      deadline: dl?.date ?? null,
      deadline_text: dl?.phrase ?? null,
      priority,
      source_context: raw.slice(0, 1000),
      flags: [],
    });
  }
  return out;
}
