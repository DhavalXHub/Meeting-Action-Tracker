// Runs the REAL supabase/schema.sql against an in-process Postgres (PGlite), never the live database.
// Only the Supabase-provided pieces are shimmed: the auth schema, auth.uid() and the anon/authenticated roles.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ADMIN = "00000000-0000-4000-8000-0000000000a1";
const ALICE = "00000000-0000-4000-8000-0000000000b1"; // employee
const BOB = "00000000-0000-4000-8000-0000000000b2"; // employee
const LATE = "00000000-0000-4000-8000-0000000000c1"; // signed up before the trigger existed

const schema = readFileSync(join(process.cwd(), "supabase", "schema.sql"), "utf8");
let db: PGlite;

const SHIM = `
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  -- Supabase grants API roles broad table/function privileges by default; RLS and explicit revokes do the gating.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

async function as<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${uid ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}
const rows = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows;
const rejects = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, re);

before(async () => {
  db = new PGlite();
  await db.exec(SHIM);
  await db.exec(schema.replace("create extension if not exists pgcrypto;", ""));
  await db.exec(`insert into public.admin_emails values ('Boss@Example.com')`); // mixed case on purpose
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${ADMIN}', 'boss@example.com', '{"full_name":"Boss"}'),
      ('${ALICE}', 'alice@example.com', '{"full_name":"Alice"}'),
      ('${BOB}', 'bob@example.com', '{}')`);
});

test("admin provisioning: only admin_emails (case-insensitive) become admin; everyone else is an employee", async () => {
  const r = await rows("select email, role from public.profiles order by email");
  assert.deepEqual(r, [
    { email: "alice@example.com", role: "employee" },
    { email: "bob@example.com", role: "employee" },
    { email: "boss@example.com", role: "admin" },
  ]);
  assert.equal((await rows("select full_name from public.profiles where id = $1", [BOB]))[0].full_name, "bob"); // default name
});

test("admin_emails is invisible to API roles", async () => {
  assert.equal((await as(ADMIN, () => rows("select * from public.admin_emails"))).length, 0);
  assert.equal((await as(ALICE, () => rows("select * from public.admin_emails"))).length, 0);
  assert.equal((await as(null, () => rows("select * from public.admin_emails"))).length, 0);
});

test("anonymous clients see nothing and cannot write or call the RPC", async () => {
  await as(null, async () => {
    for (const t of ["profiles", "meetings", "tasks"]) assert.equal((await rows(`select * from public.${t}`)).length, 0);
    await rejects(db.query(`insert into public.meetings (title, meeting_date) values ('x', '2026-01-01')`), /row-level security/);
    await rejects(db.query(`select public.create_meeting_with_tasks('x', '2026-01-01', '', '[]'::jsonb)`), /permission denied/);
  });
});

let meetingId = "";
let aliceTask = "";
let bobTask = "";

test("admin saves a meeting + tasks atomically via the RPC and sees everything", async () => {
  const tasks = JSON.stringify([
    { title: "Send budget", owner_id: ALICE, owner_name: "Alice", deadline: "2026-12-18", priority: "high", source_context: "Alice will send the budget" },
    { title: "Fix login bug", owner_id: BOB, owner_name: "Bob", deadline: null, priority: "medium" },
    { title: "Unassigned follow-up", owner_id: null, owner_name: null },
  ]);
  meetingId = (await as(ADMIN, () => rows(`select public.create_meeting_with_tasks('Weekly sync', '2026-12-14', 'notes', $1::jsonb) as id`, [tasks])))[0].id as string;
  assert.ok(meetingId);
  const all = await as(ADMIN, () => rows("select id, title, owner_id, status, priority from public.tasks order by title"));
  assert.equal(all.length, 3);
  assert.ok(all.every((t) => t.status === "pending"));
  aliceTask = all.find((t) => t.title === "Send budget")!.id as string;
  bobTask = all.find((t) => t.title === "Fix login bug")!.id as string;
  assert.equal((await as(ADMIN, () => rows("select created_by from public.meetings")))[0].created_by, ADMIN);
  assert.equal((await as(ADMIN, () => rows("select * from public.profiles"))).length, 3);
});

test("the RPC is atomic: a bad task rolls back the whole meeting", async () => {
  const bad = JSON.stringify([{ title: "ok" }, { title: "bad", priority: "urgent" }]); // violates priority check
  await as(ADMIN, () => rejects(db.query(`select public.create_meeting_with_tasks('Broken', '2026-12-14', '', $1::jsonb)`, [bad]), /priority/));
  assert.equal((await as(ADMIN, () => rows("select * from public.meetings where title = 'Broken'"))).length, 0);
});

test("employee sees only their own tasks, their meeting, and only their own profile", async () => {
  const t = await as(ALICE, () => rows("select title from public.tasks"));
  assert.deepEqual(t.map((x) => x.title), ["Send budget"]);
  assert.equal((await as(ALICE, () => rows("select * from public.meetings"))).length, 1);
  assert.deepEqual((await as(ALICE, () => rows("select id from public.profiles"))).map((x) => x.id), [ALICE]);
});

test("employee with no assigned tasks sees no meetings", async () => {
  const carol = "00000000-0000-4000-8000-0000000000d1";
  await db.exec(`insert into auth.users (id, email) values ('${carol}', 'carol@example.com')`);
  assert.equal((await as(carol, () => rows("select * from public.meetings"))).length, 0);
  assert.equal((await as(carol, () => rows("select * from public.tasks"))).length, 0);
});

test("employee cannot create meetings/tasks or call the RPC", async () => {
  await as(ALICE, async () => {
    await rejects(db.query(`insert into public.meetings (title, meeting_date) values ('x', '2026-01-01')`), /row-level security/);
    await rejects(db.query(`insert into public.tasks (meeting_id, title, owner_id) values ($1, 'self-assigned', $2)`, [meetingId, ALICE]), /row-level security/);
    await rejects(db.query(`select public.create_meeting_with_tasks('x', '2026-01-01', '', '[]'::jsonb)`), /Only admins/);
  });
});

test("employee can update the status of their own task and updated_at is bumped", async () => {
  const before = (await rows("select updated_at from public.tasks where id = $1", [aliceTask]))[0].updated_at as Date;
  await new Promise((r) => setTimeout(r, 15));
  const r = await as(ALICE, () => rows("update public.tasks set status = 'in_progress' where id = $1 returning status, updated_at", [aliceTask]));
  assert.equal(r[0].status, "in_progress");
  assert.ok((r[0].updated_at as Date) > before);
  const done = await as(ALICE, () => rows("update public.tasks set status = 'completed' where id = $1 returning status", [aliceTask]));
  assert.equal(done[0].status, "completed");
});

test("employee cannot change anything but status (reassign, retitle, reprioritise, re-date)", async () => {
  await as(ALICE, async () => {
    await rejects(db.query(`update public.tasks set owner_id = $2 where id = $1`, [aliceTask, BOB]), /only update task status/);
    await rejects(db.query(`update public.tasks set title = 'hacked' where id = $1`, [aliceTask]), /only update task status/);
    await rejects(db.query(`update public.tasks set priority = 'low' where id = $1`, [aliceTask]), /only update task status/);
    await rejects(db.query(`update public.tasks set deadline = '2030-01-01' where id = $1`, [aliceTask]), /only update task status/);
    await rejects(db.query(`update public.tasks set status = 'bogus' where id = $1`, [aliceTask]), /status/);
  });
});

test("employee cannot touch, see or delete another employee's task", async () => {
  await as(ALICE, async () => {
    assert.equal((await rows("update public.tasks set status = 'completed' where id = $1 returning id", [bobTask])).length, 0);
    assert.equal((await rows("delete from public.tasks where id = $1 returning id", [aliceTask])).length, 0); // not even their own
    assert.equal((await rows("select * from public.tasks where id = $1", [bobTask])).length, 0);
  });
  assert.equal((await rows("select status from public.tasks where id = $1", [bobTask]))[0].status, "pending");
});

test("employee cannot self-promote to admin or edit profiles", async () => {
  await as(ALICE, async () => {
    assert.equal((await rows("update public.profiles set role = 'admin' where id = $1 returning id", [ALICE])).length, 0);
    assert.equal((await rows("update public.profiles set email = 'x@y.z' where id = $1 returning id", [ALICE])).length, 0);
  });
  assert.equal((await rows("select role from public.profiles where id = $1", [ALICE]))[0].role, "employee");
});

test("admin can edit, reassign and update status of any task; employee then sees the reassigned task", async () => {
  await as(ADMIN, async () => {
    const r = await rows(
      "update public.tasks set title = 'Fix login bug (urgent)', owner_id = $2, owner_name = 'Alice', priority = 'high', deadline = '2026-12-20', status = 'in_progress' where id = $1 returning title, owner_id, priority, status",
      [bobTask, ALICE],
    );
    assert.deepEqual(r[0], { title: "Fix login bug (urgent)", owner_id: ALICE, priority: "high", status: "in_progress" });
  });
  assert.equal((await as(ALICE, () => rows("select * from public.tasks"))).length, 2);
  assert.equal((await as(BOB, () => rows("select * from public.tasks"))).length, 0);
});

test("admin can promote an employee, and the new admin gains admin rights", async () => {
  await as(ADMIN, () => rows("update public.profiles set role = 'admin' where id = $1 returning id", [BOB]));
  assert.equal((await as(BOB, () => rows("select * from public.tasks"))).length, 3);
  await as(ADMIN, () => rows("update public.profiles set role = 'employee' where id = $1 returning id", [BOB]));
  assert.equal((await as(BOB, () => rows("select * from public.tasks"))).length, 0);
});

test("only admins can delete tasks; deleting a meeting cascades to its tasks", async () => {
  await as(ADMIN, async () => {
    assert.equal((await rows("delete from public.tasks where id = $1 returning id", [aliceTask])).length, 1);
    assert.equal((await rows("delete from public.meetings where id = $1 returning id", [meetingId])).length, 1);
  });
  assert.equal((await rows("select count(*)::int as n from public.tasks"))[0].n, 0);
});

test("backfill creates missing profiles (with admin role by admin_emails) and is idempotent", async () => {
  await db.exec("alter table auth.users disable trigger on_auth_user_created");
  await db.exec(`insert into auth.users (id, email) values ('${LATE}', 'BOSS@example.com'), ('00000000-0000-4000-8000-0000000000c2', 'late@example.com')`);
  await db.exec("alter table auth.users enable trigger on_auth_user_created");
  assert.equal((await rows("select * from public.profiles where id = $1", [LATE])).length, 0); // locked-out state
  const backfill = schema.slice(schema.indexOf("-- Backfill"), schema.indexOf("-- If the admin already signed up"));
  assert.ok(backfill.includes("insert into public.profiles"));
  await db.exec(backfill);
  await db.exec(backfill); // second run must be a no-op
  const r = await rows("select email, role from public.profiles where id in ($1, '00000000-0000-4000-8000-0000000000c2') order by email", [LATE]);
  assert.deepEqual(r, [{ email: "BOSS@example.com", role: "admin" }, { email: "late@example.com", role: "employee" }]);
});
