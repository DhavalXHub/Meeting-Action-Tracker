import { test } from "node:test";
import assert from "node:assert/strict";
import { matchProfile } from "../src/lib/people";
import type { Profile } from "../src/lib/types";

const person = (id: string, full_name: string): Profile => ({ id, full_name, email: `${id}@example.com`, role: "member", other_names: [] });
const sharma = person("1", "Rahul Sharma");
const verma = person("2", "Rahul Verma");
const priya = person("3", "Priya Patel");

test("a full name never matches someone with a different surname", () => {
  assert.equal(matchProfile("Rahul Verma", [sharma, priya]), null);
});
test("a full name matches exactly, ignoring case and spacing", () => {
  assert.equal(matchProfile("  rahul   sharma ", [sharma, verma]), sharma);
});
test("a first name matches only when one person has it", () => {
  assert.equal(matchProfile("Priya", [sharma, verma, priya]), priya);
  assert.equal(matchProfile("Rahul", [sharma, verma, priya]), null);
});
test("other names stored for a person are recognised, unless two people share one", () => {
  const known = { ...sharma, other_names: ["Rahul S", "Rocky"] };
  assert.equal(matchProfile("rahul s.", [known, verma]), known);
  assert.equal(matchProfile("Rocky", [known, verma]), known);
  assert.equal(matchProfile("Rocky", [known, { ...verma, other_names: ["Rocky"] }]), null);
});
test("several names and missing names match nobody", () => {
  assert.equal(matchProfile("Rahul and Priya", [sharma, priya]), null);
  assert.equal(matchProfile(null, [sharma]), null);
});
