import { test } from "node:test";
import assert from "node:assert/strict";
import { findDeadline } from "../src/lib/dates";
import { ExtractRequestSchema } from "../src/lib/schemas";

const MEETING = "2026-12-16"; // Wednesday

const cases: [string, string | null | undefined][] = [
  ["by Friday 25 December", "2026-12-25"],
  ["by Friday, December 25", "2026-12-25"],
  ["by day after tomorrow", "2026-12-18"],
  ["by the day after tomorrow", "2026-12-18"],
  ["by Dec 20, 2028", "2028-12-20"],
  ["by 20 December 2028", "2028-12-20"],
  ["in 2 weeks", "2026-12-30"],
  ["in two weeks", "2026-12-30"],
  ["in a week", "2026-12-23"],
  ["within 3 days", "2026-12-19"],
  ["by 15/01/2027", "2027-01-15"],
  ["by 15-01-2027", "2027-01-15"],
  ["by 5/1", "2027-01-05"],
  ["by Friday next week", "2026-12-25"],
  ["by Monday next week", "2026-12-21"],
  ["by 31/02/2027", null],
  ["by 2026-02-31", null],
  ["by Feb 30", null],
  ["by the end of the month", null],
  ["by tmrw", "2026-12-17"],
  ["by Fri", "2026-12-18"],
  ["before Weds", undefined],
  ["next Thu", "2026-12-24"],
  ["we sat in the sun", undefined],
  ["we decided 5 things", undefined],
  ["fix the login page", undefined],
];

for (const [text, expected] of cases) {
  test(`deadline: "${text}"`, () => assert.equal(findDeadline(text, MEETING)?.date, expected));
}

test("the matched phrase keeps the wording of the notes", () => {
  assert.equal(findDeadline("Send it by the end of the week", MEETING)?.phrase, "end of the week");
  assert.equal(findDeadline("Send it by Friday", MEETING)?.phrase, "by Friday");
  assert.equal(findDeadline("Send it by fri", MEETING)?.phrase, "by fri");
});

test("dates that do not exist are rejected by the API schema", () => {
  for (const meeting_date of ["2026-02-31", "2027-02-29", "2026-04-31"])
    assert.equal(ExtractRequestSchema.safeParse({ notes: "x", meeting_date }).success, false, meeting_date);
  assert.ok(ExtractRequestSchema.safeParse({ notes: "x", meeting_date: "2028-02-29" }).success);
});
