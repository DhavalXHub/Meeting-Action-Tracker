import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "./database";

const BOSS = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000b1";
let t: Awaited<ReturnType<typeof createDatabase>>;
const roleOf = async (id: string) => (await t.rows("select role from public.profiles where id = $1", [id]))[0].role;

before(async () => {
  t = await createDatabase();
  await t.db.exec(`insert into public.admin_emails values ('boss@example.com')`);
});

test("an unverified sign-up with an admin's address gets no admin rights until it is verified", async () => {
  await t.rows("insert into auth.users (id, email, email_confirmed_at) values ($1, 'Boss@example.com', null), ($2, 'other@example.com', null)", [BOSS, OTHER]);
  assert.equal(await roleOf(BOSS), "employee");
  await t.rows("update auth.users set email_confirmed_at = now()");
  assert.equal(await roleOf(BOSS), "admin");
  assert.equal(await roleOf(OTHER), "employee");
});

test("the last admin cannot be demoted, but one of two can", async () => {
  const demote = (id: string) => t.as(BOSS, () => t.rows("update public.profiles set role = 'employee' where id = $1 returning id", [id]));
  await assert.rejects(demote(BOSS), /At least one admin/);
  await t.as(BOSS, () => t.rows("update public.profiles set role = 'admin' where id = $1", [OTHER]));
  assert.equal((await demote(BOSS)).length, 1);
  assert.equal(await roleOf(OTHER), "admin");
});

test("signed-in users cannot ask whether an address is an admin's", async () => {
  await assert.rejects(t.as(OTHER, () => t.rows("select public.is_listed_admin('boss@example.com')")), /permission denied/);
});
