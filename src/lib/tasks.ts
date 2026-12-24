import type { Meeting, MeetingItem, Priority, Status, Task } from "./types";

/** How many tasks one reply from the server holds. */
export const TASK_PAGE = 2_000;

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
  blocked: Task[];
  unclear: Task[];
  open: Task[];
  finished: Task[];
  questions: MeetingItem[];
};

/**
 * Builds the next agenda from facts only. Each open task appears once: overdue first, then
 * blocked, then tasks missing an owner or date, then the rest.
 */
export function buildAgenda({ meetings, tasks, items }: { meetings: Meeting[]; tasks: Task[]; items: MeetingItem[] }, scope: { series?: string; person?: string }, today: string): Agenda {
  const inScope = meetings.filter((m) => !scope.series || seriesKey(m.title) === scope.series);
  const ids = new Set(inScope.map((m) => m.id));
  const belongs = (t: Task) => (t.meeting_id ? ids.has(t.meeting_id) : !scope.series);
  const mine = tasks.filter((t) => belongs(t) && (!scope.person || t.owner_id === scope.person)).sort(byDeadline);
  const lastMeeting = inScope.map((m) => m.meeting_date).filter((d) => d <= today).sort().at(-1) ?? null;
  const left = new Set(mine.filter(isOpen));
  const take = (test: (t: Task) => boolean) => {
    const taken = [...left].filter(test);
    taken.forEach((t) => left.delete(t));
    return taken;
  };
  return {
    lastMeeting,
    overdue: take((t) => isOverdue(t, today)),
    blocked: take((t) => t.status === "blocked"),
    unclear: take((t) => !t.owner_id || !t.deadline),
    open: take(() => true),
    // Work finished before finishing times were recorded falls back to its last change.
    finished: mine.filter((t) => !isOpen(t) && (!lastMeeting || dayOf(t.completed_at ?? t.updated_at) >= lastMeeting)),
    questions: scope.person ? [] : items.filter((i) => i.kind === "question" && !i.answer && ids.has(i.meeting_id)),
  };
}

/** The local calendar day of a stored moment. */
const dayOf = (moment: string) => todayIso(new Date(moment));

/** Figures for the overview. Tasks finished before finishing times were recorded are left out, not guessed. */
export function finishedFigures(tasks: Task[]) {
  const done = tasks.filter((t) => t.completed_at);
  const dated = done.filter((t) => t.deadline);
  const days = done.map((t) => Math.max(0, daysBetween(dayOf(t.created_at), dayOf(t.completed_at!)))).sort((a, b) => a - b);
  return {
    dated: dated.length,
    onTime: dated.filter((t) => dayOf(t.completed_at!) <= t.deadline!).length,
    /** The middle value, so one very old task does not distort it. */
    typicalDays: days.length ? days[Math.floor(days.length / 2)] : null,
  };
}

/** Tasks added and finished in each of the last weeks, oldest first. Weeks start on Monday. */
export function weeklyTrend(tasks: Task[], today: string, weeks = 8): { start: string; added: number; finished: number }[] {
  const weekday = (new Date(today).getUTCDay() + 6) % 7;
  const start = (week: number) => new Date(Date.parse(today) - (weekday + 7 * (weeks - 1 - week)) * DAY).toISOString().slice(0, 10);
  const trend = Array.from({ length: weeks }, (_, i) => ({ start: start(i), added: 0, finished: 0 }));
  const weekOf = (moment: string) => trend[Math.floor(daysBetween(trend[0].start, dayOf(moment)) / 7)];
  for (const t of tasks) {
    const added = weekOf(t.created_at);
    if (added) added.added++;
    const finished = t.completed_at && weekOf(t.completed_at);
    if (finished) finished.finished++;
  }
  return trend;
}
