/** Deadline phrases with dates counted here one day at a time, without using the app's own date code. */
const DAY = 86_400_000;
const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

// A full week, month ends, a year end, and both sides of a leap day.
const MEETINGS = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-31", "2027-01-31", "2027-02-28", "2028-02-28", "2028-02-29"];

export const PHRASES = MEETINGS.flatMap((meeting): [meeting: string, phrase: string, date: string | null][] => {
  const start = Date.parse(meeting);
  const next = (name: string, from = 1) => {
    let t = start + from * DAY;
    while (NAMES[new Date(t).getUTCDay()] !== name) t += DAY;
    return t;
  };
  const later = new Date(start + 40 * DAY);
  const [d, m, y] = [later.getUTCDate(), later.getUTCMonth(), later.getUTCFullYear()];
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    ["today", iso(start)],
    ["by tomorrow", iso(start + DAY)],
    ["by the day after tomorrow", iso(start + 2 * DAY)],
    ["by Friday", iso(next("Friday"))],
    ["on Monday", iso(next("Monday"))],
    ["by Tuesday next week", iso(next("Tuesday", (next("Monday") - start) / DAY))],
    ["by the end of the week", iso(next("Friday", 0))],
    ["in 3 days", iso(start + 3 * DAY)],
    ["within two weeks", iso(start + 14 * DAY)],
    [`by ${d} ${MONTHS[m]}`, iso(+later)],
    [`by ${MONTHS[m].slice(0, 3)} ${d}, ${y}`, iso(+later)],
    [`by ${pad(d)}/${pad(m + 1)}/${y}`, iso(+later)],
    ["by 31 February", null],
    ["next month", null],
    ["soon", null],
  ].map(([phrase, date]) => [meeting, phrase as string, date]);
});
