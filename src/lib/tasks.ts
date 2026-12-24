import type { Meeting, Priority, Status, Task } from "./types";

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** Today's date where the user is, not in UTC. */
export function todayIso(now = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export const isOpen = (t: Task) => t.status !== "completed";
export const isOverdue = (t: Task, today: string) => isOpen(t) && !!t.deadline && t.deadline < today;

/** Earliest deadline first; tasks without one come last. */
export const byDeadline = (a: Task, b: Task) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.title.localeCompare(b.title);

export type DueGroup = "overdue" | "today" | "week" | "later" | "none" | "done";
export const DUE_LABEL: Record<DueGroup, string> = {
  overdue: "Overdue",
  today: "Today",
  week: "Next 7 days",
  later: "Later",
  none: "No deadline",
  done: "Completed",
};

export function dueGroup(t: Task, today: string): DueGroup {
  if (!isOpen(t)) return "done";
  if (!t.deadline) return "none";
  const days = daysBetween(today, t.deadline);
  return days < 0 ? "overdue" : days === 0 ? "today" : days <= 7 ? "week" : "later";
}

export function groupByDue(tasks: Task[], today: string): [DueGroup, Task[]][] {
  const order = Object.keys(DUE_LABEL) as DueGroup[];
  return order
    .map((g): [DueGroup, Task[]] => [g, tasks.filter((t) => dueGroup(t, today) === g).sort(byDeadline)])
    .filter(([, list]) => list.length > 0);
}

export type TaskFilters = { q?: string; status?: Status | "open"; owner?: string; priority?: Priority; due?: DueGroup };

export function filterTasks(tasks: Task[], f: TaskFilters, today: string): Task[] {
  const needle = f.q?.trim().toLowerCase();
  return tasks.filter(
    (t) =>
      (!needle || `${t.title} ${t.description} ${t.source_context}`.toLowerCase().includes(needle)) &&
      (!f.status || (f.status === "open" ? isOpen(t) : t.status === f.status)) &&
      (!f.priority || t.priority === f.priority) &&
      (!f.due || dueGroup(t, today) === f.due) &&
      (!f.owner || (f.owner === "none" ? !t.owner_id : t.owner_id === f.owner)),
  );
}

/** Meetings with the same title, ignoring dates and numbers, belong to one series. */
export const seriesKey = (title: string) =>
  title.toLowerCase().replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, " ").replace(/[^\p{L}]+/gu, " ").trim() || title.toLowerCase().trim();

export type Agenda = {
  lastMeeting: string | null;
  overdue: Task[];
  open: Task[];
  unclear: Task[];
  finished: Task[];
};

/**
 * Builds the next agenda from facts only. Each open task appears once: overdue first,
 * then tasks missing an owner or date, then the rest.
 */
export function buildAgenda(meetings: Meeting[], tasks: Task[], scope: { series?: string; person?: string }, today: string): Agenda {
  const inScope = meetings.filter((m) => !scope.series || seriesKey(m.title) === scope.series);
  const ids = new Set(inScope.map((m) => m.id));
  const mine = tasks.filter((t) => ids.has(t.meeting_id) && (!scope.person || t.owner_id === scope.person)).sort(byDeadline);
  const lastMeeting = inScope.map((m) => m.meeting_date).filter((d) => d <= today).sort().at(-1) ?? null;
  const overdue = mine.filter((t) => isOverdue(t, today));
  const rest = mine.filter((t) => isOpen(t) && !overdue.includes(t));
  const unclear = rest.filter((t) => !t.owner_id || !t.deadline);
  return {
    lastMeeting,
    overdue,
    unclear,
    open: rest.filter((t) => !unclear.includes(t)),
    finished: mine.filter((t) => !isOpen(t) && (!lastMeeting || t.updated_at.slice(0, 10) >= lastMeeting)),
  };
}
