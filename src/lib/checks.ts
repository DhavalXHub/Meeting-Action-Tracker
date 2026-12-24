import { findDeadline } from "./dates";
import { splitSentences } from "./heuristic";
import type { ExtractedItem, ExtractedTask, ReviewFlag, Task } from "./types";

/** Lower-cases and reduces punctuation and spacing to single spaces, padded so whole words can be searched. */
export const normalise = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim()} `;

const compatible = (a: string, b: string) => a === b || !a.trim() || !b.trim();

/** The date is worked out in code. The AI's own date is kept only when code cannot read the phrase. */
function resolveDeadline(t: ExtractedTask, sentences: string[], meetingDate: string, dayFirst: boolean): { deadline: string | null; flags: ReviewFlag[] } {
  const source = normalise(t.source_context);
  const phrase = t.deadline_text ?? (t.deadline && source.trim() ? (sentences.find((s) => normalise(s).includes(source)) ?? null) : null);
  const read = phrase ? findDeadline(phrase, meetingDate, dayFirst) : null;
  const deadline = read ? read.date : t.deadline;
  if (!deadline) return { deadline, flags: [t.deadline_text ? "ambiguous_deadline" : "missing_deadline"] };
  return { deadline, flags: t.deadline && read?.date !== t.deadline ? ["check_deadline"] : [] };
}

/** Checks everything the extractor claims against the notes themselves. */
export function postProcess(tasks: ExtractedTask[], notes: string, meetingDate: string, dayFirst = true): ExtractedTask[] {
  const allNotes = normalise(notes);
  const sentences = splitSentences(notes);
  const inNotes = (s: string | null) => !!s && normalise(s).trim() !== "" && allNotes.includes(normalise(s));
  const everyNameInNotes = (s: string) => s.split(/\s+and\s+|\s*[,&]\s*/i).every(inNotes);
  const seen: { title: string; owner: string; source: string }[] = [];
  const result: ExtractedTask[] = [];
  for (const t of tasks) {
    const owner = t.owner_name && everyNameInNotes(t.owner_name) ? t.owner_name : null;
    const key = { title: normalise(t.title), owner: normalise(owner ?? ""), source: normalise(t.source_context) };
    if (!key.title.trim()) continue;
    if (seen.some((s) => s.title === key.title && compatible(s.owner, key.owner) && compatible(s.source, key.source))) continue;
    seen.push(key);
    const { deadline, flags } = resolveDeadline(t, sentences, meetingDate, dayFirst);
    if (!owner) flags.unshift("missing_owner");
    if (!inNotes(t.source_context)) flags.push("source_not_found");
    // Models often repeat the source sentence as the description, which is already shown beside the task.
    const description = key.source.includes(normalise(t.description)) ? "" : t.description;
    result.push({ ...t, description, owner_name: owner, owner_group: inNotes(t.owner_group) ? t.owner_group : null, deadline, flags });
  }
  return result;
}

/** Marks each decision and question as found in the notes or not, and drops repeats. */
export function postProcessItems(items: ExtractedItem[], notes: string): ExtractedItem[] {
  const allNotes = normalise(notes);
  const seen = new Set<string>();
  return items.flatMap((item) => {
    const key = `${item.kind}${normalise(item.body)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const source = normalise(item.source_context);
    return [{ ...item, in_notes: source.trim() !== "" && allNotes.includes(source) }];
  });
}

/** Sentences the rule-based parser reads as tasks but the AI result does not cover. */
export function leftOut(found: ExtractedTask[], ruleBased: ExtractedTask[]): ExtractedTask[] {
  const covered = found.map((t) => normalise(t.source_context)).filter((s) => s.trim());
  return ruleBased.filter((t) => {
    const source = normalise(t.source_context);
    return !covered.some((c) => c.includes(source) || source.includes(c));
  });
}

/** Where a source sentence sits in the notes, allowing for different spacing and punctuation. */
export function locateSource(notes: string, source: string): { start: number; end: number } | null {
  const words = normalise(source).trim().split(" ").filter(Boolean);
  if (words.length === 0) return null;
  const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(String.raw`[^\p{L}\p{M}\p{N}]+`);
  const m = new RegExp(String.raw`(?<![\p{L}\p{N}])${pattern}(?![\p{L}\p{N}])[)\]"”'’]*[.!?]*`, "iu").exec(notes);
  return m && { start: m.index, end: m.index + m[0].length };
}

/** An open task that looks like the same work: most of the meaningful words in both titles agree. */
export function similarOpenTask(title: string, tasks: Task[]): Task | null {
  const wordsOf = (s: string) => new Set(normalise(s).split(" ").filter((w) => w.length > 2 && w !== "the" && w !== "and"));
  const wanted = wordsOf(title);
  if (wanted.size === 0) return null;
  const overlap = (t: Task) => {
    const other = wordsOf(t.title);
    const shared = [...wanted].filter((w) => other.has(w)).length;
    return shared / (wanted.size + other.size - shared);
  };
  return tasks.find((t) => t.status !== "completed" && overlap(t) >= 0.6) ?? null;
}
