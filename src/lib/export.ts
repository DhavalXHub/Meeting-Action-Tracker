import { STATUS_LABEL, type Meeting, type Task } from "./types";

/** Spreadsheets run cells that start with these characters as formulas, so they are prefixed with a quote. */
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

export function tasksToCsv(tasks: Task[], ownerOf: (t: Task) => string, meetingOf: (t: Task) => string): string {
  const rows = tasks.map((t) => [t.title, t.description, ownerOf(t), t.deadline ?? "", t.priority, STATUS_LABEL[t.status], meetingOf(t), t.source_context]);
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

/** All-day calendar entries for the open tasks that have a deadline. */
export function tasksToIcs(tasks: Task[], meetingOf: (t: Task) => string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const nextDay = (iso: string) => new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10);
  const events = tasks
    .filter((t) => t.deadline && t.status !== "completed")
    .flatMap((t) => [
      "BEGIN:VEVENT",
      `UID:${t.id}@meeting-action-tracker`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${t.deadline!.replaceAll("-", "")}`,
      `DTEND;VALUE=DATE:${nextDay(t.deadline!).replaceAll("-", "")}`,
      `SUMMARY:${icsText(t.title)}`,
      `DESCRIPTION:${icsText([t.description, `From: ${meetingOf(t)}`].filter(Boolean).join("\n"))}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Meeting Action Tracker//EN", "CALSCALE:GREGORIAN", ...events, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

/** A plain-text recap for WhatsApp, Slack or email. The original notes are never included. */
export function recapText(meeting: Meeting, tasks: Task[], ownerOf: (t: Task) => string, formatDate: (iso: string) => string): string {
  const line = (t: Task) => `${t.status === "completed" ? "[done] " : ""}${t.title} (${ownerOf(t)}, ${t.deadline ? `due ${formatDate(t.deadline)}` : "no deadline"})`;
  const body = tasks.length ? tasks.map((t, i) => `${i + 1}. ${line(t)}`).join("\n") : "No action items.";
  return `${meeting.title}, ${formatDate(meeting.meeting_date)}\n\n${body}`;
}
