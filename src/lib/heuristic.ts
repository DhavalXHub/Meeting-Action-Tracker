// Deterministic rule-based extractor. Used when no LLM key is configured or the
// LLM response is unusable. Conservative by design: it prefers missing a task
// over inventing one.
import { findDeadline } from "./dates";
import type { ExtractedTask } from "./types";

const MODAL = /\b(will|shall|should|must|needs? to|has to|have to|is going to|are going to|to)\b/i;
const NON_ACTION = /^(we )?(discussed|talked|reviewed|noted|agreed that|decided|the team discussed|there was)\b/i;
const NON_PERSON = new Set(["we", "i", "it", "they", "this", "that", "there", "everyone", "someone", "the", "team", "you"]);

export function splitSentences(notes: string): string[] {
  return notes
    .split(/\r?\n|(?<=[.!?;])\s+/)
    .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((s) => s.length > 3);
}

export function heuristicExtract(notes: string, meetingDate: string): ExtractedTask[] {
  const out: ExtractedTask[] = [];
  for (const raw of splitSentences(notes)) {
    const sentence = raw.replace(/^(action( item)?|todo|ai)\s*[:\-]\s*/i, "");
    const explicitAction = sentence !== raw;
    if (NON_ACTION.test(sentence) && !explicitAction) continue;

    const mm = sentence.match(MODAL);
    if (!mm && !explicitAction) continue;
    // "to" alone only counts as "Name to do X" (e.g. "Rahul to send the deck").
    if (mm && mm[1].toLowerCase() === "to" && !/^[A-Z][a-z]+\s+to\s/.test(sentence) && !explicitAction) continue;

    let subject = mm ? sentence.slice(0, mm.index).trim() : "";
    let predicate = mm ? sentence.slice((mm.index ?? 0) + mm[0].length).trim() : sentence;

    let owner: string | null = null;
    const at = sentence.match(/@([A-Z][\w-]*)/);
    if (at) owner = at[1];
    else if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?$/.test(subject) && !NON_PERSON.has(subject.toLowerCase())) owner = subject;
    else {
      const assigned = sentence.match(/\b(?:assigned to|owner:?)\s+([A-Z][a-z]+)/);
      if (assigned) owner = assigned[1];
    }
    if (!owner && /^(we|i|you)$/i.test(subject)) subject = "";

    const dl = findDeadline(sentence, meetingDate);
    if (dl) {
      const re = new RegExp("\\s*\\b(by|on|before|due)?\\s*" + dl.phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
      predicate = predicate.replace(re, "");
    }
    predicate = predicate.replace(/[.!;,\s]+$/, "").replace(/^(be )?(also )?/i, "");
    if (predicate.length < 3) continue;
    const title = predicate[0].toUpperCase() + predicate.slice(1);
    const lower = sentence.toLowerCase();
    const priority = /\b(urgent|asap|critical|blocker|high priority)\b/.test(lower) ? "high" : /\blow priority|nice to have\b/.test(lower) ? "low" : "medium";

    out.push({
      title: title.slice(0, 300),
      description: subject && !owner ? `${subject} ${mm?.[0] ?? ""} ${predicate}`.replace(/\s+/g, " ").trim() : "",
      owner_name: owner,
      deadline: dl?.date ?? null,
      deadline_text: dl?.phrase ?? null,
      priority,
      source_context: raw,
      status: "pending",
      flags: [],
    });
  }
  return out;
}
