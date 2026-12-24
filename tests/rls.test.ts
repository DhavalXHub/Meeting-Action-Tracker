import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDatabase } from "./database";

type Database = Awaited<ReturnType<typeof createDatabase>>;
let { db, rows, as } = {} as Database;
const uid = (n: number) => `00000000-0000-4000-8000-0000000000${n}`;
const [OWNER, ADMIN, RAHUL, PRIYA, OUTSIDER, REMOVED] = [11, 12, 13, 14, 15, 16].map(uid);
const [A_MEETING, B_MEETING] = [21, 22].map(uid);
let A = "";
let B = "";

const one = async (sql: string, params: unknown[] = []) => Object.values((await rows(sql, params))[0])[0] as string;
const rejects = (who: string | null, sql: string, re: RegExp) => as(who, () => assert.rejects(rows(sql), re));
const idOf = (title: string) => one("select id from public.tasks where title = $1", [title]);
const save = (who: string, workspace: string, id: string, meeting: object) => as(who, () => one("select public.save_meeting($1, $2, $3::jsonb)", [workspace, id, JSON.stringify(meeting)]));
const invite = async (who: string, workspace: string, role = "member", email: string | null = null) => as(who, () => one("select public.create_invitation($1, $2, $3, 7)", [workspace, role, email]));
const accept = (who: string, token: string) => as(who, () => one("select public.accept_invitation($1)", [token]));

before(async () => {
  ({ db, rows, as } = await createDatabase());
  for (const [id, email, name] of [
    [OWNER, "owner@example.com", "Olive Owner"],
    [ADMIN, "admin@example.com", "Adam Admin"],
    [RAHUL, "rahul@example.com", "Rahul Sharma"],
    [PRIYA, "priya@example.com", "Priya Patel"],
    [OUTSIDER, "outsider@example.com", "Otto Outsider"],
    [REMOVED, "removed@example.com", "Rita Removed"],
  ])
    await rows("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, JSON.stringify({ full_name: name })]);
  A = await as(OWNER, () => one("select public.create_workspace('Team A')"));
  B = await as(OUTSIDER, () => one("select public.create_workspace('Team B')"));
  await accept(ADMIN, await invite(OWNER, A, "admin", "Admin@Example.com"));
  const link = await invite(ADMIN, A);
  for (const person of [RAHUL, PRIYA, REMOVED]) await accept(person, link);
  await save(ADMIN, A, A_MEETING, {
    title: "Weekly sync",
    meeting_date: "2026-12-14",
    original_notes: "Zebra budget. Rahul will send the budget.",
    summary: "Budget and login.",
    people: [PRIYA],
    tasks: [
      { title: "Send budget", owner_id: RAHUL, deadline: "2026-12-18", priority: "high", source_context: "Rahul will send the budget." },
      { title: "Fix login", owner_id: PRIYA },
      { title: "Old promise", owner_id: REMOVED },
      { title: "Review the UI", owner_name: "design team" },
    ],
    items: [{ kind: "decision", body: "Launch in March" }, { kind: "question", body: "Who hosts the demo?" }],
  });
  await as(RAHUL, async () => {
    await rows("insert into public.task_comments (task_id, workspace_id, body) values ($1, $2, 'Half done')", [await idOf("Send budget"), A]);
    await rows("insert into public.task_requests (task_id, workspace_id, kind, new_deadline, reason) values ($1, $2, 'new_date', '2026-12-28', 'Bank is closed')", [await idOf("Send budget"), A]);
  });
  await save(OUTSIDER, B, B_MEETING, { title: "Secret plan", meeting_date: "2026-12-14", original_notes: "Zebra secret", tasks: [{ title: "Hidden work", owner_id: OUTSIDER }], items: [{ kind: "decision", body: "Hidden decision" }] });
  await as(ADMIN, async () => {
    await rows("select public.create_share_link($1, false, 7)", [A_MEETING]);
    await rows(`insert into public.drafts (workspace_id, data) values ($1, '{"notes":"x"}')`, [A]);
  });
  await as(RAHUL, () => rows("select public.create_calendar_feed()"));
  await as(OWNER, () => rows("select public.remove_member($1, $2, null)", [A, REMOVED]));
});

const TABLES = ["workspaces", "memberships", "invitations", "meetings", "meeting_people", "meeting_items", "tasks", "task_comments", "task_events", "task_requests", "notifications", "drafts", "share_links", "calendar_feeds", "profiles"];
const count = async (who: string | null, table: string) => as(who, async () => (await rows(`select ${["meetings", "invitations", "share_links"].includes(table) ? "id" : table === "calendar_feeds" ? "user_id" : "*"} from public.${table}`)).length);

test("every table has row level security and no rule for visitors", async () => {
  const open = await rows("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
  assert.deepEqual(open, []);
  for (const table of [...TABLES, "admin_emails"]) await rejects(null, `select 1 from public.${table}`, /permission denied/);
});

test("each role sees exactly the rows meant for it", async () => {
  const seen: Record<string, number[]> = {};
  for (const [who, id] of Object.entries({ OWNER, ADMIN, RAHUL, PRIYA, REMOVED })) {
    seen[who] = [];
    for (const table of TABLES) seen[who].push(await count(id, table));
  }
  //            ws mem inv mtg ppl itm tsk com evt req ntf drf lnk cal prof
  assert.deepEqual(seen.OWNER, [1, 4, 1, 1, 1, 2, 4, 1, 5, 1, 1, 0, 1, 0, 1]);
  assert.deepEqual(seen.ADMIN, [1, 4, 1, 1, 1, 2, 4, 1, 5, 1, 2, 1, 1, 0, 1]);
  assert.deepEqual(seen.RAHUL, [1, 4, 0, 1, 1, 2, 1, 1, 1, 1, 1, 0, 0, 1, 1]);
  assert.deepEqual(seen.PRIYA, [1, 4, 0, 1, 1, 2, 1, 0, 1, 0, 1, 0, 0, 0, 1]);
  assert.deepEqual(seen.REMOVED, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
});

test("nobody can read or change anything in another workspace", async () => {
  await as(OUTSIDER, async () => {
    for (const table of ["meetings", "meeting_people", "meeting_items", "tasks", "task_comments", "task_events", "task_requests", "notifications", "drafts", "share_links", "memberships", "invitations"])
      assert.equal((await rows(`select 1 from public.${table} where workspace_id = $1`, [A])).length, 0, table);
    assert.equal((await rows("update public.tasks set title = 'x' where workspace_id = $1 returning id", [A])).length, 0);
    assert.equal((await rows("update public.meetings set title = 'x' where workspace_id = $1 returning id", [A])).length, 0);
    assert.equal((await rows("update public.workspaces set name = 'x' where id = $1 returning id", [A])).length, 0);
    for (const table of ["tasks", "meetings", "meeting_items", "invitations", "share_links"]) assert.equal((await rows(`delete from public.${table} where workspace_id = $1 returning id`, [A])).length, 0, table);
    assert.equal((await rows("select * from public.list_people($1)", [A])).length, 0);
    assert.equal(await one("select public.meeting_notes($1)", [A_MEETING]), null);
  });
  for (const sql of [
    `select public.search('${A}', 'zebra')`,
    `select public.save_meeting('${A}', gen_random_uuid(), '{"title":"x","meeting_date":"2026-01-01"}')`,
    `select public.add_to_meeting('${A_MEETING}', '[]', '[]')`,
    `select public.create_share_link('${A_MEETING}', true, 7)`,
    `select public.create_invitation('${A}', 'member', null, 7)`,
    `select public.set_role('${A}', '${RAHUL}', 'admin')`,
    `select public.remove_member('${A}', '${RAHUL}')`,
    `select public.delete_workspace('${A}', 'Team A')`,
    `select public.use_ai('${A}', 'text', 'x')`,
  ])
    await rejects(OUTSIDER, sql, /Not allowed|Only an owner/);
  await rejects(OUTSIDER, `insert into public.tasks (workspace_id, title, owner_id, created_by) values ('${A}', 'x', '${OUTSIDER}', '${OUTSIDER}')`, /row-level security/);
  await rejects(OUTSIDER, `insert into public.meeting_items (workspace_id, meeting_id, kind, body) values ('${B}', '${A_MEETING}', 'decision', 'x')`, /foreign key/);
  await rejects(OUTSIDER, `insert into public.meeting_people (workspace_id, meeting_id, user_id) values ('${B}', '${B_MEETING}', '${RAHUL}')`, /foreign key/);
});

test("a task cannot be tied to another workspace's meeting or person, even by an admin", async () => {
  await assert.rejects(save(OWNER, A, uid(23), { title: "x", meeting_date: "2026-01-01", tasks: [{ title: "t", owner_id: OUTSIDER }] }), /foreign key/);
  assert.equal((await rows("select 1 from public.meetings where id = $1", [uid(23)])).length, 0); // the whole meeting is undone
  await rejects(ADMIN, `insert into public.tasks (workspace_id, meeting_id, title, created_by) values ('${A}', '${B_MEETING}', 'x', '${ADMIN}')`, /foreign key/);
  await rejects(ADMIN, `update public.tasks set owner_id = '${OUTSIDER}' where title = 'Fix login'`, /foreign key/);
  await rejects(ADMIN, `update public.tasks set workspace_id = '${B}'`, /permission denied/);
});

test("notes are closed at the database and open only through the meeting's setting", async () => {
  for (const who of [OWNER, ADMIN, RAHUL, PRIYA]) {
    await rejects(who, "select original_notes from public.meetings", /permission denied/);
    await rejects(who, "select * from public.meetings", /permission denied/);
  }
  const notes = (who: string) => as(who, () => one("select public.meeting_notes($1)", [A_MEETING]));
  const access = (value: string) => as(ADMIN, () => rows("update public.meetings set notes_access = $1 where id = $2 returning id", [value, A_MEETING]));
  assert.match(await notes(ADMIN), /Zebra/);
  assert.deepEqual([await notes(RAHUL), await notes(PRIYA)], [null, null]);
  await access("present");
  assert.equal(await notes(RAHUL), null);
  assert.match(await notes(PRIYA), /Zebra/);
  await access("workspace");
  assert.match(await notes(RAHUL), /Zebra/);
  assert.deepEqual([await notes(OUTSIDER), await notes(REMOVED)], [null, null]);
  await access("admins");
});

test("search follows the same rules, and gives no hint about notes the reader cannot open", async () => {
  const search = (who: string, q: string) => as(who, async () => (await rows("select kind, title from public.search($1, $2)", [A, q])).map((r) => `${r.kind}: ${r.title}`));
  assert.deepEqual(await search(ADMIN, "zebra"), ["meeting: Weekly sync"]);
  assert.deepEqual(await search(RAHUL, "zebra"), []);
  assert.deepEqual(await search(RAHUL, "budg"), ["task: Send budget", "meeting: Weekly sync"]);
  assert.deepEqual(await search(PRIYA, "march"), ["decision: Launch in March"]);
  assert.deepEqual(await search(PRIYA, "design"), []);
  for (const odd of ["", "   ", "'", "a & | !", "\\", "((("]) assert.ok(Array.isArray(await search(ADMIN, odd)));
});

test("members change only how their own task is going", async () => {
  const mine = await idOf("Send budget");
  await as(RAHUL, async () => {
    assert.equal((await rows("update public.tasks set status = 'in_progress' where id = $1 returning id", [mine])).length, 1);
    await assert.rejects(rows("update public.tasks set status = 'blocked' where id = $1", [mine]), /blocked_needs_reason/);
    await rows("update public.tasks set status = 'blocked', blocked_reason = 'No access' where id = $1", [mine]);
    await rows(`update public.tasks set accepted_at = '2001-01-01', checklist = '[{"text":"a","done":true}]' where id = $1`, [mine]);
    for (const change of ["title = 'x'", "description = 'x'", "deadline = '2030-01-01'", "priority = 'low'", `owner_id = '${PRIYA}'`, "owner_id = null", "helpers = 'x'"])
      await assert.rejects(rows(`update public.tasks set ${change} where id = $1`, [mine]), /Members can only/, change);
    for (const change of ["created_at = now()", "date_changes = 0", "completed_at = null", "source_context = 'x'", "meeting_id = null"])
      await assert.rejects(rows(`update public.tasks set ${change} where id = $1`, [mine]), /permission denied/, change);
    assert.equal((await rows("update public.tasks set status = 'completed' where title = 'Fix login' returning id")).length, 0);
    assert.equal((await rows("delete from public.tasks returning id")).length, 0);
    assert.equal((await rows("update public.meetings set title = 'x' returning id")).length, 0);
  });
  const task = (await rows("select accepted_at, status from public.tasks where id = $1", [mine]))[0];
  assert.ok((task.accepted_at as Date).getFullYear() > 2020); // the database sets the time itself
  for (const sql of [
    `insert into public.tasks (workspace_id, title, owner_id, created_by) values ('${A}', 'x', '${PRIYA}', '${RAHUL}')`,
    `insert into public.tasks (workspace_id, meeting_id, title, owner_id, created_by) values ('${A}', '${A_MEETING}', 'x', '${RAHUL}', '${RAHUL}')`,
    `insert into public.tasks (workspace_id, title, owner_id, created_by) values ('${A}', 'x', '${RAHUL}', '${ADMIN}')`,
    `insert into public.meeting_items (workspace_id, meeting_id, kind, body) values ('${A}', '${A_MEETING}', 'decision', 'x')`,
    `insert into public.meeting_people (workspace_id, meeting_id, user_id) values ('${A}', '${A_MEETING}', '${RAHUL}')`,
    `insert into public.drafts (workspace_id, data) values ('${A}', '{}')`,
  ])
    await rejects(RAHUL, sql, /row-level security/);
  await rejects(RAHUL, `select public.save_meeting('${A}', gen_random_uuid(), '{}')`, /Not allowed/);
  await rejects(RAHUL, `select public.use_ai('${A}', 'text', 'x')`, /Not allowed/);
  await rejects(RAHUL, `insert into public.task_events (task_id, workspace_id, field) values ('${mine}', '${A}', 'x')`, /permission denied/);
});

test("members can keep a task of their own, and edit or delete it", async () => {
  await as(RAHUL, async () => {
    const id = await one("insert into public.tasks (workspace_id, title, owner_id, created_by) values ($1, 'My own', $2, $2) returning id", [A, RAHUL]);
    await rows("update public.tasks set title = 'My own work', deadline = '2027-01-01' where id = $1", [id]);
    await assert.rejects(rows("update public.tasks set owner_id = $2 where id = $1", [id, PRIYA]), /Members can only/);
    assert.equal((await rows("delete from public.tasks where id = $1 returning id", [id])).length, 1);
  });
});

test("history, date changes and finishing times are recorded by the database", async () => {
  const id = await as(ADMIN, () => one("insert into public.tasks (workspace_id, title, deadline, created_by) values ($1, 'Track me', '2026-12-20', $2) returning id", [A, ADMIN]));
  await as(ADMIN, async () => {
    await rows("update public.tasks set deadline = '2026-12-22' where id = $1", [id]);
    await rows("update public.tasks set deadline = '2026-12-24', owner_id = $2 where id = $1", [id, RAHUL]);
    await rows("update public.tasks set status = 'completed' where id = $1", [id]);
  });
  const task = (await rows("select date_changes, completed_at from public.tasks where id = $1", [id]))[0];
  assert.equal(task.date_changes, 2);
  assert.ok(task.completed_at);
  const history = await as(RAHUL, () => rows("select actor_name, field, old_value, new_value from public.task_events where task_id = $1 order by id", [id]));
  assert.deepEqual(history.map((e) => [e.field, e.old_value, e.new_value]), [
    ["created", null, null],
    ["deadline", "2026-12-20", "2026-12-22"],
    ["deadline", "2026-12-22", "2026-12-24"],
    ["owner", null, "Rahul Sharma"],
    ["status", "pending", "completed"],
  ]);
  assert.ok(history.every((e) => e.actor_name === "Adam Admin"));
  await as(ADMIN, () => rows("update public.tasks set status = 'pending' where id = $1", [id]));
  assert.equal(await one("select completed_at from public.tasks where id = $1", [id]), null);
});

test("a date request is answered once, by an admin, and both sides are told", async () => {
  const request = await one("select id from public.task_requests");
  await rejects(RAHUL, `select public.decide_request('${request}', true)`, /Not allowed/);
  await rejects(OUTSIDER, `select public.decide_request('${request}', true)`, /Not allowed/);
  await rejects(RAHUL, `insert into public.task_requests (task_id, workspace_id, kind, reason) select id, workspace_id, 'not_mine', 'x' from public.tasks where title = 'Send budget'`, /duplicate key/);
  await as(OWNER, () => rows("select public.decide_request($1, true)", [request]));
  await rejects(OWNER, `select public.decide_request('${request}', false)`, /already answered/);
  const task = (await rows("select deadline::text, date_changes from public.tasks where title = 'Send budget'"))[0];
  assert.deepEqual(task, { deadline: "2026-12-28", date_changes: 1 });
  assert.deepEqual((await as(RAHUL, () => rows("select kind from public.notifications order by created_at"))).map((n) => n.kind), ["assigned", "assigned", "approved"]);
  assert.ok((await as(ADMIN, () => rows("select kind from public.notifications"))).some((n) => n.kind === "request"));
  await rejects(RAHUL, "update public.notifications set title = 'x'", /permission denied/);
});

test("saying a task is not mine gives it back once approved", async () => {
  const id = await idOf("Fix login");
  const request = await as(PRIYA, () => one("insert into public.task_requests (task_id, workspace_id, kind, reason) values ($1, $2, 'not_mine', 'I moved team') returning id", [id, A]));
  await as(ADMIN, () => rows("select public.decide_request($1, true)", [request]));
  assert.equal(await one("select owner_id from public.tasks where id = $1", [id]), null);
  assert.equal((await as(PRIYA, () => rows("select 1 from public.tasks where id = $1", [id]))).length, 0);
  await as(ADMIN, () => rows("update public.tasks set owner_id = $2 where id = $1", [id, PRIYA]));
});

test("reminders arrive once per deadline, however often the job runs", async () => {
  const id = await as(ADMIN, () => one("insert into public.tasks (workspace_id, title, owner_id, deadline, created_by) values ($1, 'Late work', $2, current_date - 3, $3) returning id", [A, PRIYA, ADMIN]));
  await as(PRIYA, () => rows("update public.profiles set time_zone = 'Pacific/Kiritimati' where id = $1", [PRIYA]));
  // Pick a zone where it is already morning, so the test does not depend on the time it runs.
  await rows("update public.profiles set time_zone = (select name from pg_timezone_names where extract(hour from now() at time zone name) between 9 and 14 and name like '%/%' limit 1) where id = $1", [PRIYA]);
  const reminders = () => rows("select kind from public.notifications where task_id = $1 and kind <> 'assigned' order by created_at", [id]);
  const run = () => rows("select private.send_reminders()");
  await run();
  await run();
  assert.deepEqual((await reminders()).map((r) => r.kind), ["overdue"]);
  await as(ADMIN, () => rows("update public.tasks set deadline = (select (now() at time zone time_zone)::date + 1 from public.profiles where id = $2) where id = $1", [id, ADMIN]));
  await rows("update public.tasks set deadline = (select (now() at time zone time_zone)::date + 1 from public.profiles where id = $2) where id = $1", [id, PRIYA]);
  await run();
  await run();
  assert.deepEqual((await reminders()).map((r) => r.kind), ["overdue", "due_soon"]);
  await rejects(PRIYA, "select private.send_reminders()", /permission denied/);
  await rejects(PRIYA, `update public.profiles set time_zone = 'Nowhere/Land' where id = '${PRIYA}'`, /Unknown time zone/);
  await as(ADMIN, () => rows("delete from public.tasks where id = $1", [id]));
});

test("before eight in the morning nobody is reminded", async () => {
  await as(ADMIN, () => rows("insert into public.tasks (workspace_id, title, owner_id, deadline, created_by) values ($1, 'Early work', $2, current_date - 3, $3)", [A, PRIYA, ADMIN]));
  await rows("update public.profiles set time_zone = (select name from pg_timezone_names where extract(hour from now() at time zone name) between 1 and 6 and name like '%/%' limit 1) where id = $1", [PRIYA]);
  await rows("select private.send_reminders()");
  assert.equal((await rows("select 1 from public.notifications where title = 'Early work' and kind = 'overdue'")).length, 0);
});

test("invitations: bound to an address, expiring, cancellable, and never shown again", async () => {
  await rejects(RAHUL, `select public.create_invitation('${A}', 'member', null, 7)`, /Not allowed/);
  await rejects(ADMIN, `select public.create_invitation('${A}', 'admin', null, 7)`, /needs an email/);
  await rejects(ADMIN, "select token_hash from public.invitations", /permission denied/);
  const token = await invite(ADMIN, A, "member", "someone@example.com");
  await assert.rejects(accept(OUTSIDER, token), /another email address/);
  assert.deepEqual(await as(null, () => rows("select * from public.preview_invitation($1)", [token])), [{ workspace: "Team A", role: "member", for_address: true }]);
  await rows("update public.invitations set expires_at = now() - interval '1 minute' where email = 'someone@example.com'");
  assert.equal((await as(null, () => rows("select * from public.preview_invitation($1)", [token]))).length, 0);
  await assert.rejects(accept(OUTSIDER, token), /has ended/);
  const link = await invite(ADMIN, A);
  await as(ADMIN, () => rows("delete from public.invitations where email is null"));
  await assert.rejects(accept(OUTSIDER, link), /has ended/);
  await assert.rejects(accept(OUTSIDER, "made-up"), /has ended/);
});

test("an unverified address cannot use an invitation meant for it", async () => {
  const late = uid(17);
  await rows("insert into auth.users (id, email, email_confirmed_at) values ($1, 'late@example.com', null)", [late]);
  const token = await invite(ADMIN, A, "admin", "late@example.com");
  await assert.rejects(accept(late, token), /another email address/);
  await rows("update auth.users set email_confirmed_at = now() where id = $1", [late]);
  await accept(late, token);
  await assert.rejects(accept(late, token), /has ended/); // works once
  await as(OWNER, () => rows("select public.remove_member($1, $2, null)", [A, late]));
});

test("roles: admins manage members, only owners manage owners, and one owner always stays", async () => {
  const role = (who: string, person: string, to: string) => as(who, () => rows("select public.set_role($1, $2, $3)", [A, person, to]));
  await assert.rejects(role(RAHUL, RAHUL, "admin"), /Not allowed/);
  await assert.rejects(role(ADMIN, ADMIN, "owner"), /Only an owner/);
  await assert.rejects(role(ADMIN, OWNER, "member"), /Only an owner/);
  await assert.rejects(role(OWNER, OWNER, "admin"), /at least one owner/);
  await role(ADMIN, RAHUL, "admin");
  await role(ADMIN, RAHUL, "member");
  await rejects(ADMIN, "update public.memberships set role = 'owner'", /permission denied/);
  await rejects(OWNER, `select public.remove_member('${A}', '${OWNER}')`, /at least one owner/);
  await rejects(ADMIN, `select public.remove_member('${A}', '${OWNER}')`, /Not allowed/);
  await rejects(RAHUL, `select public.remove_member('${A}', '${PRIYA}')`, /Not allowed/);
});

test("nobody comes back with an invitation from before they were removed", async () => {
  const temp = uid(19);
  await rows("insert into auth.users (id, email) values ($1, 'back@example.com')", [temp]);
  const link = await invite(ADMIN, A);
  await accept(temp, await invite(ADMIN, A, "admin", "back@example.com"));
  const own = await invite(temp, A, "admin", "second@example.com");
  const again = await invite(ADMIN, A, "member", "back@example.com");
  const unrelated = await invite(ADMIN, A, "member", "friend@example.com");
  await as(OWNER, () => rows("select public.remove_member($1, $2, null)", [A, temp]));
  for (const token of [link, own, again]) await assert.rejects(accept(temp, token), /has ended/);
  assert.equal((await as(null, () => rows("select * from public.preview_invitation($1)", [unrelated]))).length, 1);
  // Losing the admin role ends them too, but leaves the team's open link alone.
  await accept(temp, await invite(ADMIN, A, "admin", "back@example.com"));
  const open = await invite(ADMIN, A);
  const second = await invite(temp, A, "admin", "second@example.com");
  await as(OWNER, () => rows("select public.set_role($1, $2, 'member')", [A, temp]));
  await assert.rejects(accept(temp, second), /has ended/);
  await accept(temp, open);
  // A member who is invited as an admin becomes one; an admin who opens a member link stays an admin.
  await accept(temp, await invite(ADMIN, A, "admin", "back@example.com"));
  await accept(temp, open);
  assert.equal(await one("select role from public.memberships where user_id = $1", [temp]), "admin");
  await as(OWNER, () => rows("select public.remove_member($1, $2, null)", [A, temp]));
});

test("a former admin no longer sees the tasks they approved", async () => {
  const temp = uid(20);
  await rows("insert into auth.users (id, email) values ($1, 'former@example.com')", [temp]);
  await accept(temp, await invite(ADMIN, A, "admin", "former@example.com"));
  await save(temp, A, uid(25), { title: "Private talk", meeting_date: "2026-12-20", tasks: [{ title: "Quiet work", owner_id: PRIYA, source_context: "Priya will do the quiet work." }] });
  const id = await idOf("Quiet work");
  await as(OWNER, () => rows("select public.set_role($1, $2, 'member')", [A, temp]));
  await as(PRIYA, () => rows("insert into public.task_comments (task_id, workspace_id, body) values ($1, $2, 'Quiet comment')", [id, A]));
  await as(temp, async () => {
    for (const table of ["tasks", "task_comments", "task_events", "notifications", "meetings"]) assert.equal((await rows(`select 1 from public.${table}`)).length, 0, table);
    assert.equal((await rows("select * from public.search($1, 'quiet')", [A])).length, 0);
  });
  await as(OWNER, () => rows("select public.remove_member($1, $2, null)", [A, temp]));
  await as(ADMIN, () => rows("delete from public.meetings where id = $1", [uid(25)]));
});

test("a request ends when its task is finished", async () => {
  const id = await as(ADMIN, () => one("insert into public.tasks (workspace_id, title, owner_id, created_by) values ($1, 'Almost done', $2, $3) returning id", [A, PRIYA, ADMIN]));
  await as(PRIYA, async () => {
    await rows("insert into public.task_requests (task_id, workspace_id, kind, reason) values ($1, $2, 'not_mine', 'x')", [id, A]);
    await rows("update public.tasks set status = 'completed' where id = $1", [id]);
  });
  assert.equal((await rows("select 1 from public.task_requests where task_id = $1", [id])).length, 0);
  await as(ADMIN, () => rows("delete from public.tasks where id = $1", [id]));
});

test("removing someone hands over open work and keeps their name on finished work", async () => {
  const temp = uid(18);
  await rows(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'temp@example.com', '{"full_name":"Tara Temp"}')`, [temp]);
  await accept(temp, await invite(ADMIN, A));
  await as(ADMIN, async () => {
    for (const title of ["Open work", "Done work"]) await rows("insert into public.tasks (workspace_id, title, owner_id, created_by) values ($1, $2, $3, $4)", [A, title, temp, ADMIN]);
    await rows("update public.tasks set status = 'completed' where title = 'Done work'");
    await rows("select public.remove_member($1, $2, $3)", [A, temp, PRIYA]);
  });
  assert.deepEqual(await rows("select title, owner_id, owner_name from public.tasks where title in ('Open work', 'Done work') order by title"), [
    { title: "Done work", owner_id: null, owner_name: "Tara Temp" },
    { title: "Open work", owner_id: PRIYA, owner_name: null },
  ]);
  assert.deepEqual(await rows("select owner_name from public.tasks where title = 'Old promise'"), [{ owner_name: "Rita Removed" }]);
});

test("profiles show only what is needed", async () => {
  const people = await as(RAHUL, () => rows("select full_name, email from public.list_people($1)", [A]));
  assert.deepEqual(people.filter((p) => p.email), [{ full_name: "Rahul Sharma", email: "rahul@example.com" }]);
  assert.equal(people.length, 4);
  assert.ok((await as(ADMIN, () => rows("select email from public.list_people($1)", [A]))).every((p) => p.email));
  await rejects(RAHUL, "update public.profiles set role = 'admin'", /permission denied/);
  await rejects(RAHUL, "update public.profiles set email = 'x@y.z'", /permission denied/);
  await rejects(RAHUL, `update public.profiles set full_name = '  ' where id = '${RAHUL}'`, /1 to 120/);
});

test("saving the same meeting twice stores it once", async () => {
  const meeting = { title: "Twice", meeting_date: "2026-12-20", tasks: [{ title: "Only once" }] };
  await save(ADMIN, A, uid(24), meeting);
  await save(ADMIN, A, uid(24), meeting);
  assert.equal(await one("select count(*)::int from public.tasks where title = 'Only once'"), 1);
  await assert.rejects(save(ADMIN, A, uid(24), { ...meeting, title: "Changed" }), /already saved/); // never "saved" while dropping changes
  await assert.rejects(save(OUTSIDER, B, uid(24), meeting), /duplicate key/); // an id from another workspace gives nothing away
});

test("work raised again moves the open task instead of adding another", async () => {
  const id = await idOf("Fix login");
  await as(ADMIN, () => rows("select public.add_to_meeting($1, $2::jsonb, $3::jsonb)", [A_MEETING, JSON.stringify([{ title: "Fix the login", update_id: id, deadline: "2027-02-01", source_context: "Priya still needs to fix login." }]), "[]"]));
  assert.deepEqual(await rows("select deadline::text, owner_id from public.tasks where id = $1", [id]), [{ deadline: "2027-02-01", owner_id: PRIYA }]);
  assert.match(await one("select body from public.task_comments where task_id = $1", [id]), /Raised again in "Weekly sync": Priya still/);
  const hidden = await idOf("Hidden work");
  await assert.rejects(as(ADMIN, () => rows("select public.add_to_meeting($1, $2::jsonb, '[]')", [A_MEETING, JSON.stringify([{ title: "x", update_id: hidden }])])), /finished or deleted/);
  await as(ADMIN, () => rows("update public.tasks set status = 'completed' where id = $1", [id]));
  await assert.rejects(as(ADMIN, () => rows("select public.add_to_meeting($1, $2::jsonb, '[]')", [A_MEETING, JSON.stringify([{ title: "x", update_id: id, deadline: "2028-01-01" }])])), /finished or deleted/);
  await as(ADMIN, () => rows("update public.tasks set status = 'pending' where id = $1", [id]));
});

test("a shared recap shows no notes unless chosen, and ends when cancelled or expired", async () => {
  const link = (withNotes: boolean) => as(ADMIN, () => one("select public.create_share_link($1, $2, 7)", [A_MEETING, withNotes]));
  const read = async (token: string) => (await as(null, () => one("select public.read_shared_recap($1)", [token]))) as unknown as { notes: string | null; tasks: object[]; title: string } | null;
  const plain = await link(false);
  assert.equal((await read(plain))!.title, "Weekly sync");
  assert.equal((await read(plain))!.notes, null);
  assert.doesNotMatch(JSON.stringify(await read(plain)), /@/, "no address of anyone in the team");
  assert.match((await read(await link(true)))!.notes!, /Zebra/);
  await rows("update public.share_links set expires_at = now() where include_notes = false");
  assert.equal(await read(plain), null);
  await as(ADMIN, () => rows("delete from public.share_links"));
  assert.equal(await read("nope"), null);
  await rejects(RAHUL, `select public.create_share_link('${A_MEETING}', false, 7)`, /Not allowed/);
});

test("a calendar link shows its owner's open deadlines and stops when replaced", async () => {
  const make = () => as(PRIYA, () => one("select public.create_calendar_feed()"));
  const read = async (token: string) => (await as(null, () => one("select public.read_calendar($1)", [token]))) as unknown as { title: string }[] | null;
  const first = await make();
  assert.ok((await read(first))!.some((t) => t.title === "Fix login"));
  const second = await make();
  assert.equal(await read(first), null);
  await as(PRIYA, () => rows("delete from public.calendar_feeds"));
  assert.equal(await read(second), null);
});

test("AI limits count per person across servers", async () => {
  const use = () => as(OWNER, () => one("select public.use_ai($1, 'text', 'ip')", [A]));
  const results = [];
  for (let i = 0; i < 22; i++) results.push(await use());
  assert.deepEqual([results[0], results[19], results[21]], ["ok", "ok", "minute"]);
  await rows("update private.usage set period = period - interval '1 hour' where key like 'ai:minute%'");
  await rows("update private.usage set used = 40 where key like 'text:user:%'");
  assert.equal(await use(), "user");
  await rejects(OWNER, "select * from private.usage", /permission denied/);
});

test("private helpers cannot be called directly", async () => {
  for (const sql of [`select private.take('x', 'day', 1)`, `select private.open_invitation('x')`, `select private.add_tasks('${A}', '${A_MEETING}', '[]')`, `select private.new_token()`])
    await rejects(RAHUL, sql, /permission denied/);
  for (const sql of [`select public.create_workspace('x')`, `select public.delete_account()`, `select public.meeting_notes('${A_MEETING}')`]) await rejects(null, sql, /permission denied/);
});

test("deleting an account removes private workspaces, and leaves shared ones in order", async () => {
  await rejects(OWNER, "select public.delete_account()", /at least one owner/);
  await as(OUTSIDER, () => rows("select public.delete_account()"));
  assert.equal(await one("select count(*)::int from public.workspaces where id = $1", [B]), 0);
  assert.equal(await one("select count(*)::int from public.meetings where workspace_id = $1", [B]), 0);
  assert.equal(await one("select count(*)::int from auth.users where id = $1", [OUTSIDER]), 0);
  // Invitations made by someone who deletes their account end with it.
  await as(OWNER, () => rows("select public.set_role($1, $2, 'admin')", [A, RAHUL]));
  const theirs = await invite(RAHUL, A, "admin", "rahul.two@example.com");
  await as(RAHUL, () => rows("select public.delete_account()"));
  assert.equal((await as(null, () => rows("select * from public.preview_invitation($1)", [theirs]))).length, 0);
  assert.equal((await rows("select owner_name from public.tasks where title = 'Send budget'"))[0].owner_name, "Rahul Sharma");
});

test("a workspace is deleted only by its owner, by name", async () => {
  await rejects(ADMIN, `select public.delete_workspace('${A}', 'Team A')`, /Only an owner/);
  await rejects(OWNER, `select public.delete_workspace('${A}', 'team a')`, /does not match/);
  await as(OWNER, () => rows("select public.delete_workspace($1, 'Team A')", [A]));
  for (const table of TABLES.filter((t) => !["workspaces", "profiles", "calendar_feeds"].includes(t))) assert.equal(await one(`select count(*)::int from public.${table}`), 0, table);
  await db.close();
});
