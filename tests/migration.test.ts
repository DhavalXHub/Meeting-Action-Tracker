import { test } from "node:test";
import assert from "node:assert/strict";
import { createDatabase, migrations } from "./database";

const id = (n: number) => `00000000-0000-4000-8000-0000000000${n}`;
const [BOSS, SECOND, RAHUL, PRIYA] = [11, 12, 13, 14].map(id);

/** The database as it was before workspaces, with data in it. */
async function oldDatabase() {
  const t = await createDatabase("20261225");
  await t.db.exec(`
    insert into public.admin_emails values ('second@example.com'), ('boss@example.com');
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${BOSS}', 'boss@example.com', '{"full_name":"Boss"}'), ('${SECOND}', 'second@example.com', '{"full_name":"Second"}'),
      ('${RAHUL}', 'rahul@example.com', '{"full_name":"Rahul Sharma"}'), ('${PRIYA}', 'priya@example.com', '{}');
    update public.profiles set created_at = '2026-01-01' where id = '${BOSS}';
    insert into public.meetings (id, title, meeting_date, original_notes, created_by) values ('${id(21)}', 'Sync', '2026-12-01', 'Private words', '${BOSS}'), ('${id(22)}', 'Empty', '2026-12-02', '', null);
    insert into public.tasks (id, meeting_id, title, owner_id, owner_name, deadline, status, updated_at) values
      ('${id(31)}', '${id(21)}', 'Send budget', '${RAHUL}', 'Rahul', '2026-12-05', 'completed', '2026-12-04T10:00:00Z'),
      ('${id(32)}', '${id(21)}', 'Review UI', null, 'design team', null, 'pending', '2026-12-03T10:00:00Z')`);
  return t;
}
const upgrade = async (t: Awaited<ReturnType<typeof oldDatabase>>) => {
  for (const m of migrations.filter((x) => x.name >= "20261225")) await t.db.exec(m.sql);
};

test("existing people, meetings and tasks move into one workspace unchanged", async () => {
  const t = await oldDatabase();
  const read = async () => ({
    profiles: await t.rows("select id, full_name, email, role, created_at from public.profiles order by id"),
    meetings: await t.rows("select id, title, meeting_date, original_notes, created_by, created_at from public.meetings order by id"),
    tasks: await t.rows("select id, meeting_id, title, description, owner_id, owner_name, deadline, priority, status, source_context, created_at, updated_at from public.tasks order by id"),
    admins: await t.rows("select * from public.admin_emails order by email"),
  });
  const before = await read();
  await upgrade(t);
  assert.deepEqual(await read(), before);
  assert.equal((await t.rows("select count(distinct workspace_id)::int as n from (select workspace_id from public.meetings union all select workspace_id from public.tasks union all select id from public.workspaces) x"))[0].n, 1);
  assert.deepEqual(await t.rows("select user_id, role from public.memberships order by user_id"), [
    { user_id: BOSS, role: "owner" }, // the oldest admin
    { user_id: SECOND, role: "admin" },
    { user_id: RAHUL, role: "member" },
    { user_id: PRIYA, role: "member" },
  ]);
  // When old work was finished is not known, so it is not made up.
  assert.equal((await t.rows("select completed_at from public.tasks where id = $1", [id(31)]))[0].completed_at, null);
});

test("the chosen owner is used when one is set", async () => {
  const t = await oldDatabase();
  await t.db.exec("select set_config('app.first_owner', 'Second@example.com', false)");
  await upgrade(t);
  assert.deepEqual(await t.rows("select user_id from public.memberships where role = 'owner'"), [{ user_id: SECOND }]);
});

test("an empty database gets no made-up workspace", async () => {
  const t = await createDatabase();
  assert.equal((await t.rows("select * from public.workspaces")).length, 0);
});
