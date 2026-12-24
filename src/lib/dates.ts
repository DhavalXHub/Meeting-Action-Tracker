// Resolve relative deadline phrases against the meeting date (UTC, date-only).
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

const PREFIX = String.raw`\b(?:(?:by|on|before|due)\s+)?(?:the\s+)?`;
const WEEKDAY = `(${DAYS.join("|")})`;
const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\.(?=\s+\d))?`;
const DAY = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;
const YEAR = String.raw`(?:,?\s+(\d{4}))?`;
const COUNT = String.raw`(\d{1,2}|an?|${NUMBER_WORDS.slice(1).join("|")})`;

const re = (source: string) => new RegExp(source, "i");
const ISO_DATE = re(String.raw`\b(\d{4})-(\d{2})-(\d{2})\b`);
const NUMERIC_DATE = re(String.raw`${PREFIX}(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b`);
// Without a year, "5/1" could be a fraction or a score, so a word such as "by" is required.
const NUMERIC_SHORT = re(String.raw`\b(?:by|on|before|due)\s+(\d{1,2})/(\d{1,2})\b`);
const MONTH_FIRST = re(String.raw`${PREFIX}(?:${WEEKDAY},?\s+)?${MONTH}\s+${DAY}\b${YEAR}`);
const DAY_FIRST = re(String.raw`${PREFIX}(?:${WEEKDAY},?\s+)?${DAY}\s+(?:of\s+)?${MONTH}(?![a-z])${YEAR}`);
const WEEKDAY_NEXT_WEEK = re(String.raw`${PREFIX}${WEEKDAY}\s+next\s+week\b`);
// Short names need "by" or "next" before them, because "sat", "sun" and "wed" are also words.
const SHORT_WEEKDAY = /\b((?:by|on|before|due|next)\s+)(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)\b/gi;
const WEEKDAY_ONLY = re(String.raw`\b(?:(?:by|on|before|due)\s+)?(next\s+|this\s+)?${WEEKDAY}\b`);
const IN_PERIOD = re(String.raw`\b(?:in|within)\s+${COUNT}\s+(day|week)s?\b`);
const END_OF_WEEK = /\b(?:end of (?:the |this )?week|eow)\b/i;
const VAGUE = /\b(?:next week|next month|soon|asap|later|end of (?:the )?month|this week|next sprint|eom)\b/i;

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

/** Builds an ISO date, or null when the day does not exist (31 February). Months are 1-12. */
function calendarDate(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? toIso(d) : null;
}

export function isRealDate(iso: string): boolean {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m !== null && calendarDate(Number(m[1]), Number(m[2]), Number(m[3])) !== null;
}

/** A date written without a year means its next occurrence on or after the meeting. */
function nextOccurrence(meetingDate: string, month: number, day: number): string | null {
  const year = Number(meetingDate.slice(0, 4));
  const thisYear = calendarDate(year, month, day);
  return thisYear && thisYear >= meetingDate ? thisYear : calendarDate(year + 1, month, day);
}

function countOf(word: string): number {
  if (/^an?$/i.test(word)) return 1;
  const n = NUMBER_WORDS.indexOf(word.toLowerCase());
  return n > 0 ? n : Number(word);
}

export type DeadlineResult = { phrase: string; date: string | null } | null;

/**
 * Finds a deadline phrase in a sentence. Returns the phrase as written and a
 * resolved ISO date, or date=null when it is too vague or does not exist.
 * More specific forms are tried first: "Friday 25 December" is a date, not "Friday".
 */
export function findDeadline(sentence: string, meetingDate: string, dayBeforeMonth = true): DeadlineResult {
  const short = sentence.match(SHORT_WEEKDAY)?.[0];
  const full = short?.replace(SHORT_WEEKDAY, (_, before: string, day: string) => before + DAYS.find((d) => d.startsWith(day.slice(0, 3).toLowerCase())));
  if (!short || !full) return findWrittenDeadline(sentence, meetingDate, dayBeforeMonth);
  const result = findWrittenDeadline(sentence.replace(short, full), meetingDate, dayBeforeMonth);
  return result && { ...result, phrase: result.phrase.replace(full, short) };
}

function findWrittenDeadline(sentence: string, meetingDate: string, dayBeforeMonth: boolean): DeadlineResult {
  const base = parseIso(meetingDate);
  const dow = base.getUTCDay();
  const found = (m: RegExpMatchArray, date: string | null) => ({ phrase: m[0].trim(), date });
  const after = (days: number) => toIso(addDays(base, days));

  let m = sentence.match(ISO_DATE);
  if (m) return found(m, calendarDate(Number(m[1]), Number(m[2]), Number(m[3])));

  // 5/1 is 5 January in India and 1 May in the US. The workspace chooses.
  const [d, mo] = dayBeforeMonth ? [1, 2] : [2, 1];
  m = sentence.match(NUMERIC_DATE);
  if (m) return found(m, calendarDate(Number(m[3]), Number(m[mo]), Number(m[d])));
  m = sentence.match(NUMERIC_SHORT);
  if (m) return found(m, nextOccurrence(meetingDate, Number(m[mo]), Number(m[d])));

  const dayFirst = sentence.match(DAY_FIRST);
  m = dayFirst ?? sentence.match(MONTH_FIRST);
  if (m) {
    const [day, monthName] = dayFirst ? [m[2], m[3]] : [m[3], m[2]];
    const month = MONTHS.indexOf(monthName.slice(0, 3).toLowerCase()) + 1;
    return found(m, m[4] ? calendarDate(Number(m[4]), month, Number(day)) : nextOccurrence(meetingDate, month, Number(day)));
  }

  m = sentence.match(WEEKDAY_NEXT_WEEK);
  if (m) {
    const mondayBased = (day: number) => (day + 6) % 7;
    return found(m, after(7 - mondayBased(dow) + mondayBased(DAYS.indexOf(m[1].toLowerCase()))));
  }
  m = sentence.match(WEEKDAY_ONLY);
  if (m) {
    const target = DAYS.indexOf(m[2].toLowerCase());
    let diff = (target - dow + 7) % 7;
    if (diff === 0) diff = 7; // "Friday" said on a Friday means next Friday
    if (m[1]?.trim().toLowerCase() === "next" && diff < 7 && target > dow) diff += 7; // "next Friday" on Monday = Friday of next week
    return found(m, after(diff));
  }

  m = sentence.match(/\b(?:the\s+)?day after tomorrow\b/i);
  if (m) return found(m, after(2));
  m = sentence.match(/\b(?:tomorrow|tmrw|tmr)\b/i);
  if (m) return found(m, after(1));
  m = sentence.match(/\b(?:today|end of (?:the )?day|eod)\b/i);
  if (m) return found(m, meetingDate);
  m = sentence.match(IN_PERIOD);
  if (m) return found(m, after(countOf(m[1]) * (m[2].toLowerCase() === "week" ? 7 : 1)));
  m = sentence.match(END_OF_WEEK);
  if (m) return found(m, after((5 - dow + 7) % 7));
  m = sentence.match(VAGUE);
  if (m) return found(m, null);
  return null;
}
