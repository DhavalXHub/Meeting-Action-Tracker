import { matchProfile } from "@/lib/people";
import type { Extraction } from "@/lib/store";
import { isOpen } from "@/lib/tasks";
import type { AddToMeetingInput, ExtractedTask, ItemKind, Priority, Profile, Task } from "@/lib/types";

/** A task on the review screen, before anyone approved it. */
export type Draft = {
  key: string;
  title: string;
  description: string;
  owner_id: string | null;
  /** Names or a group from the notes that could not be matched to exactly one person. */
  said_owners: string[];
  is_group: boolean;
  deadline: string | null;
  said_deadline: string | null;
  priority: Priority;
  source_context: string;
  check_deadline: boolean;
  /** The source is not in the notes, so a person has to confirm it. */
  unconfirmed: boolean;
  /** An open task from an earlier meeting to update instead of adding a new one. */
  update_id: string | null;
};
export type DraftItem = { key: string; kind: ItemKind; body: string; source_context: string; unconfirmed: boolean };
export type Review = Pick<Extraction, "possible" | "engine" | "warning" | "extracted_by" | "summary"> & { drafts: Draft[]; items: DraftItem[] };

export const BLANK: Omit<Draft, "key"> = {
  title: "", description: "", owner_id: null, said_owners: [], is_group: false, deadline: null, said_deadline: null, priority: "medium", source_context: "", check_deadline: false, unconfirmed: false, update_id: null,
};

export function toDraft(t: ExtractedTask, profiles: Profile[]): Draft {
  const names = t.owner_name?.split(/\s+and\s+|\s*[,&]\s*/i).filter(Boolean) ?? [];
  const person = names.length === 1 ? matchProfile(names[0], profiles) : null;
  return {
    ...BLANK,
    key: crypto.randomUUID(),
    title: t.title,
    description: t.description,
    owner_id: person?.id ?? null,
    said_owners: person ? [] : names.length ? names : t.owner_group ? [t.owner_group] : [],
    is_group: !t.owner_name && !!t.owner_group,
    deadline: t.deadline,
    said_deadline: t.deadline_text,
    priority: t.priority,
    source_context: t.source_context,
    check_deadline: t.flags.includes("check_deadline"),
    unconfirmed: t.flags.includes("source_not_found"),
  };
}

/** The other people named for a task, once one of them is responsible. */
export function helpersOf(d: Draft, profiles: Profile[]): string {
  if (!d.owner_id || d.said_owners.length < 2) return "";
  return d.said_owners.filter((name) => matchProfile(name, profiles)?.id !== d.owner_id).join(", ");
}

export function questionsFor(d: Draft): string[] {
  const list: string[] = [];
  if (!d.owner_id && !d.update_id) {
    const said = d.said_owners.join(" and ");
    list.push(!said ? "Nobody was named as the owner." : d.is_group ? `“${said}” is a group. Who is responsible?` : d.said_owners.length > 1 ? `${said} were named. Who is responsible?` : `Who is “${said}”?`);
  }
  if (!d.deadline && !d.update_id) list.push(d.said_deadline ? `When is “${d.said_deadline}”?` : "No deadline was mentioned.");
  if (d.check_deadline) list.push("Check this date against the notes.");
  return list;
}
export const needsAttention = (d: Draft) => d.unconfirmed || questionsFor(d).length > 0;

/** Puts the tasks that need an answer first. */
export function toReview({ tasks, items, ...rest }: Extraction, profiles: Profile[]): Review {
  const drafts = tasks.map((t) => toDraft(t, profiles));
  return {
    possible: rest.possible,
    engine: rest.engine,
    warning: rest.warning,
    extracted_by: rest.extracted_by,
    summary: rest.summary,
    drafts: [...drafts.filter(needsAttention), ...drafts.filter((d) => !needsAttention(d))],
    items: items.map((i) => ({ key: crypto.randomUUID(), kind: i.kind, body: i.body, source_context: i.source_context, unconfirmed: !i.in_notes })),
  };
}

/** Two tasks become one. The first one's answers win, and nothing the others said is lost. */
export function mergeDrafts(list: Draft[]): Draft {
  const [first, ...others] = list;
  const known = <K extends keyof Draft>(key: K) => list.find((d) => d[key])?.[key] ?? first[key];
  return {
    ...first,
    description: [first.description, ...others.map((d) => [d.title, d.description].filter(Boolean).join(": "))].filter(Boolean).join("\n").slice(0, 2000),
    owner_id: known("owner_id"),
    said_owners: [...new Set(list.flatMap((d) => d.said_owners))],
    deadline: known("deadline"),
    said_deadline: known("said_deadline"),
    unconfirmed: list.every((d) => d.unconfirmed),
  };
}

/** "Book the hall and order lunch" becomes two tasks with the same owner, date and source. */
export function splitDraft(d: Draft): [Draft, Draft] {
  const at = d.title.search(/\s+(?:and|&)\s+|;\s*|,\s+/i);
  const [one, two] = at > 0 ? [d.title.slice(0, at), d.title.slice(at).replace(/^(?:\s+(?:and|&)\s+|[;,]\s*)/i, "")] : [d.title, ""];
  return [{ ...d, title: one }, { ...d, key: crypto.randomUUID(), title: two && two[0].toUpperCase() + two.slice(1), description: "", update_id: null }];
}

/** A task that was finished or deleted since it was chosen cannot be updated, so the draft becomes a new task. */
export const withOpenUpdate = (d: Draft, tasks: Task[]): Draft => (d.update_id && !tasks.some((t) => t.id === d.update_id && isOpen(t)) ? { ...d, update_id: null } : d);

/** Turns what a person approved into what is saved, or says what is still in the way. */
export function approved(review: Review, profiles: Profile[], tasks: Task[]): AddToMeetingInput {
  const { items } = review;
  const drafts = review.drafts.map((d) => withOpenUpdate(d, tasks));
  if (drafts.some((d) => !d.title.trim())) throw new Error("Every task needs a title.");
  if (items.some((i) => !i.body.trim())) throw new Error("A decision or question is empty. Write it or remove it.");
  if (drafts.some((d) => d.unconfirmed) || items.some((i) => i.unconfirmed)) throw new Error("Confirm or remove everything whose sentence is not in the notes.");
  return {
    tasks: drafts.map((d) => ({
      title: d.title.trim(),
      description: d.description.trim(),
      owner_id: d.owner_id,
      owner_name: d.owner_id ? null : d.said_owners.join(" and ").slice(0, 120) || null,
      helpers: helpersOf(d, profiles),
      deadline: d.deadline,
      priority: d.priority,
      source_context: d.source_context,
      update_id: d.update_id,
    })),
    items: items.map(({ kind, body, source_context }) => ({ kind, body: body.trim(), source_context })),
  };
}

/** Takes one step back: brings back what the step removed or replaced, and keeps every later edit to the rest. */
export function undoStep<T extends { key: string }>(now: T[], before: T[], after: T[]): T[] {
  const lost = before.filter((x) => !after.includes(x));
  const gone = new Set([...lost, ...after.filter((x) => !before.includes(x))].map((x) => x.key));
  const result = now.filter((x) => !gone.has(x.key));
  for (const item of lost) {
    const earlier = before.slice(0, before.indexOf(item)).map((x) => x.key);
    result.splice(result.findLastIndex((x) => earlier.includes(x.key)) + 1, 0, item);
  }
  return result;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** "3 tasks, 1 decision and 2 questions" */
export function countText({ drafts, items }: Pick<Review, "drafts" | "items">): string {
  const parts = [
    [drafts.length, "task"],
    [items.filter((i) => i.kind === "decision").length, "decision"],
    [items.filter((i) => i.kind === "question").length, "question"],
  ].flatMap(([n, word]) => (n ? [plural(n as number, word as string)] : []));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
}
