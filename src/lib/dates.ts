// Resolve relative deadline phrases against the meeting date (UTC, date-only).
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function parseIso(s: string): Date {
  return new Date(s + "T00:00:00Z");
}
function addDays(d: Date, n: number): Date {
  const c = new Date(d);
  c.setUTCDate(c.getUTCDate() + n);
  return c;
}
export function weekdayName(iso: string): string {
  const n = DAYS[parseIso(iso).getUTCDay()];
  return n[0].toUpperCase() + n.slice(1);
}

export type DeadlineResult = { phrase: string; date: string | null } | null;

/**
 * Finds a deadline phrase in a sentence. Returns the matched phrase and a
 * resolved ISO date, or date=null when the phrase is too vague to resolve.
 */
export function findDeadline(sentence: string, meetingDate: string): DeadlineResult {
  const s = sentence.toLowerCase();
  const base = parseIso(meetingDate);
  const dow = base.getUTCDay();

  let m = s.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (m && !Number.isNaN(Date.parse(m[1]))) return { phrase: m[1], date: m[1] };

  m = s.match(/\b(?:by|on|before|due)?\s*(next\s+|this\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    const target = DAYS.indexOf(m[2]);
    let diff = (target - dow + 7) % 7;
    if (diff === 0) diff = 7; // "Friday" said on a Friday means next Friday
    if (m[1]?.trim() === "next" && diff < 7 && target > dow) diff += 7; // "next Friday" on Monday = Friday of next week
    return { phrase: m[0].trim(), date: toIso(addDays(base, diff)) };
  }

  m = s.match(/\b(?:by|on|before|due)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  const m2 = s.match(/\b(?:by|on|before|due)?\s*(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/);
  if (m || m2) {
    const month = MONTHS.indexOf((m ? m[1] : m2![2]) as string);
    const day = Number(m ? m[2] : m2![1]);
    let d = new Date(Date.UTC(base.getUTCFullYear(), month, day));
    if (d.getUTCMonth() !== month) return { phrase: (m ?? m2)![0].trim(), date: null };
    if (d < base) d = new Date(Date.UTC(base.getUTCFullYear() + 1, month, day));
    return { phrase: (m ?? m2)![0].trim(), date: toIso(d) };
  }

  if (/\btomorrow\b/.test(s)) return { phrase: "tomorrow", date: toIso(addDays(base, 1)) };
  if (/\b(today|end of (the )?day|eod)\b/.test(s)) return { phrase: "today", date: meetingDate };
  m = s.match(/\bin (\d{1,2}) days?\b/);
  if (m) return { phrase: m[0], date: toIso(addDays(base, Number(m[1]))) };
  if (/\b(end of (the |this )?week|eow)\b/.test(s)) {
    const diff = (5 - dow + 7) % 7;
    return { phrase: "end of week", date: toIso(addDays(base, diff)) };
  }
  m = s.match(/\b(next week|next month|soon|asap|later|end of (the )?month|this week|next sprint|eom)\b/);
  if (m) return { phrase: m[0], date: null };
  return null;
}
