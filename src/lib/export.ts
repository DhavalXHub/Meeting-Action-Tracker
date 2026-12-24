import { STATUS_LABEL, type Meeting, type MeetingItem, type Task } from "./types";

/** Spreadsheets run cells that start with these characters as formulas, so they are prefixed with a quote. */
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

export function tasksToCsv(tasks: Task[], ownerOf: (t: Task) => string, meetingOf: (t: Task) => string | null): string {
  const rows = tasks.map((t) => [t.title, t.description, ownerOf(t), t.deadline ?? "", t.priority, STATUS_LABEL[t.status], meetingOf(t) ?? "", t.source_context]);
  const head = ["Task", "Description", "Owner", "Deadline", "Priority", "Status", "Meeting", "Source"];
  // The byte order mark makes Excel read the file as UTF-8.
  return "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** Calendar lines may hold at most 75 bytes; longer ones continue on the next line after a space. */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = new TextEncoder().encode(char).length;
    if (bytes + size > 74) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  return [...out, current].join("\r\n ");
}

export type Deadline = { id: string; title: string; description: string; deadline: string; meeting: string | null };

/** All-day calendar entries for the open tasks that have a deadline. */
export const tasksToIcs = (tasks: Task[], meetingOf: (t: Task) => string | null, now?: Date): string =>
  deadlinesToIcs(tasks.flatMap((t) => (t.deadline && t.status !== "completed" ? [{ ...t, deadline: t.deadline, meeting: meetingOf(t) }] : [])), now);

export function deadlinesToIcs(tasks: Deadline[], now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const nextDay = (iso: string) => new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10);
  const events = tasks.flatMap((t) => [
    "BEGIN:VEVENT",
    `UID:${t.id}@meeting-action-tracker`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${t.deadline.replaceAll("-", "")}`,
    `DTEND;VALUE=DATE:${nextDay(t.deadline).replaceAll("-", "")}`,
    `SUMMARY:${icsText(t.title)}`,
    `DESCRIPTION:${icsText([t.description, t.meeting && `From: ${t.meeting}`].filter(Boolean).join("\n"))}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Meeting Action Tracker//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

/** A plain-text recap for WhatsApp, Slack or email. The original notes are never included. */
export function recapText(meeting: Meeting, items: MeetingItem[], tasks: Task[], ownerOf: (t: Task) => string, formatDate: (iso: string) => string): string {
  const line = (t: Task) => `${t.status === "completed" ? "[done] " : ""}${t.title} (${ownerOf(t)}, ${t.deadline ? `due ${formatDate(t.deadline)}` : "no deadline"})`;
  const list = (title: string, lines: string[]) => (lines.length ? `${title}\n${lines.join("\n")}` : "");
  const of = (kind: MeetingItem["kind"]) => items.filter((i) => i.kind === kind);
  return [
    `${meeting.title}, ${formatDate(meeting.meeting_date)}`,
    meeting.summary,
    list("Decisions", of("decision").map((i) => `- ${i.body}`)),
    list("Tasks", tasks.map((t, i) => `${i + 1}. ${line(t)}`)) || "No tasks.",
    list("Open questions", of("question").filter((i) => !i.answer).map((i) => `- ${i.body}`)),
  ]
    .filter(Boolean)
    .join("\n\n");
}
