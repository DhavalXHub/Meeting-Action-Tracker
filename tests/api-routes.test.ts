// Sends real requests through the real route handlers and database rules. Only Supabase's own service is stood in for.
import "./server-only-stub";
import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createBackend, tokenFor } from "./supabase";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
const ROUTES = {
  account: () => import("../src/app/api/account/route"),
  calendar: () => import("../src/app/api/calendar/route"),
  "calendar/:token": () => import("../src/app/api/calendar/[token]/route"),
  "comments/:id": () => import("../src/app/api/comments/[id]/route"),
  data: () => import("../src/app/api/data/route"),
  draft: () => import("../src/app/api/draft/route"),
  extract: () => import("../src/app/api/extract/route"),
  health: () => import("../src/app/api/health/route"),
  invitations: () => import("../src/app/api/invitations/route"),
  "invitations/accept": () => import("../src/app/api/invitations/accept/route"),
  "invitations/preview": () => import("../src/app/api/invitations/preview/route"),
  "invitations/:id": () => import("../src/app/api/invitations/[id]/route"),
  "items/:id": () => import("../src/app/api/items/[id]/route"),
  "links/:id": () => import("../src/app/api/links/[id]/route"),
  meetings: () => import("../src/app/api/meetings/route"),
  "meetings/:id": () => import("../src/app/api/meetings/[id]/route"),
  "meetings/:id/add": () => import("../src/app/api/meetings/[id]/add/route"),
  "meetings/:id/links": () => import("../src/app/api/meetings/[id]/links/route"),
  notifications: () => import("../src/app/api/notifications/route"),
  "people/:id": () => import("../src/app/api/people/[id]/route"),
  recap: () => import("../src/app/api/recap/route"),
  "requests/:id": () => import("../src/app/api/requests/[id]/route"),
  search: () => import("../src/app/api/search/route"),
  tasks: () => import("../src/app/api/tasks/route"),
  "tasks/:id": () => import("../src/app/api/tasks/[id]/route"),
  "tasks/:id/comments": () => import("../src/app/api/tasks/[id]/comments/route"),
  "tasks/:id/requests": () => import("../src/app/api/tasks/[id]/requests/route"),
  transcribe: () => import("../src/app/api/transcribe/route"),
  workspaces: () => import("../src/app/api/workspaces/route"),
  "workspaces/:id": () => import("../src/app/api/workspaces/[id]/route"),
} satisfies Record<string, () => Promise<object>>;

type Reply = { status: number; body: never; text: string };
let backend: Awaited<ReturnType<typeof createBackend>>;
const people = {} as Record<"owner" | "admin" | "member" | "other" | "outsider" | "removed", string>;
let workspace = "";
const NOTES = "Rahul will send the budget by Friday.\nDecision: launch in March.\nOpen question: who hosts the demo?";
const MEETING = crypto.randomUUID();
const logs: string[] = [];

/** Calls one of our routes, such as call("member", "GET", "tasks"). */
async function call(who: keyof typeof people | null, method: string, route: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  const parts = route.split("?")[0].split("/");
  const pattern = Object.keys(ROUTES).find((r) => r === parts.join("/")) ?? Object.keys(ROUTES).find((r) => r.split("/").length === parts.length && r.split("/").every((p, i) => p.startsWith(":") || p === parts[i]));
  assert.ok(pattern, `no route for ${route}`);
  const params = Object.fromEntries(pattern.split("/").flatMap((p, i) => (p.startsWith(":") ? [[p.slice(1), parts[i]]] : [])));
  const handler = ((await ROUTES[pattern as keyof typeof ROUTES]()) as unknown as Record<string, Handler>)[method];
  const res = await handler(
    new Request(`http://localhost/api/${route}`, {
      method,
      headers: { ...(who && { authorization: `Bearer ${tokenFor(people[who])}` }), "x-workspace": workspace, ...headers },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
    }),
    { params: Promise.resolve(params as never) },
  );
  const text = await res.text();
  return { status: res.status, text, body: (text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : undefined) as never };
}
const taskId = async (title: string) => (await backend.rows("select id from public.tasks where title = $1", [title]))[0].id as string;

before(async () => {
  backend = await createBackend();
  mock.method(globalThis, "fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    assert.equal(new URL(request.url).host, "db.test", "nothing else may be contacted");
    return backend.handle(request);
  });
  for (const level of ["error", "warn", "log"] as const) mock.method(console, level, (...args: unknown[]) => logs.push(args.join(" ")));
  for (const who of ["owner", "admin", "member", "other", "outsider", "removed"] as const) people[who] = await backend.addUser(`${who}@example.com`, who === "member" ? "Rahul Sharma" : `Test ${who}`);
  workspace = ((await call("owner", "POST", "workspaces", { name: "Team A" })).body as { id: string }).id;
  const invite = async (role: string, email: string | null) => ((await call("owner", "POST", "invitations", { role, email, days: 7 })).body as { token: string }).token;
  assert.equal((await call("admin", "POST", "invitations/accept", { token: await invite("admin", "admin@example.com") })).status, 200);
  const link = await invite("member", null);
  for (const who of ["member", "other", "removed"] as const) assert.equal((await call(who, "POST", "invitations/accept", { token: link })).status, 200);
  assert.equal((await call("owner", "DELETE", `people/${people.removed}`, { hand_to: null })).status, 204);
  assert.equal((await call("outsider", "POST", "workspaces", { name: "Team B" })).status, 201);
  const saved = await call("admin", "POST", "meetings", {
    id: MEETING, title: "Budget call", meeting_date: "2026-12-16", summary: "", notes_access: "admins", people: [people.other], original_notes: NOTES, extracted_by: "simple rules",
    tasks: [{ title: "Send the budget", owner_id: people.member, owner_name: null, deadline: "2026-12-18", priority: "medium", source_context: "Rahul will send the budget by Friday." }],
    items: [{ kind: "decision", body: "Launch in March" }, { kind: "question", body: "Who hosts the demo?" }],
  });
  assert.deepEqual([saved.status, saved.body], [201, { id: MEETING }]);
});
after(() => mock.restoreAll());

test("every request that changes or reads team data is refused to visitors, outsiders and removed people", async () => {
  const id = await taskId("Send the budget");
  const requests: [string, string, unknown?][] = [
    ["GET", "data"], ["GET", "tasks"], ["POST", "tasks", { title: "x" }], ["GET", `tasks/${id}`], ["PATCH", `tasks/${id}`, { status: "completed" }], ["DELETE", `tasks/${id}`],
    ["POST", `tasks/${id}/comments`, { body: "x" }], ["POST", `tasks/${id}/requests`, { kind: "not_mine", reason: "x" }], ["DELETE", `comments/${id}`], ["POST", `requests/${id}`, { approve: true }],
    ["POST", "meetings", {}], ["GET", `meetings/${MEETING}`], ["PATCH", `meetings/${MEETING}`, { title: "x" }], ["DELETE", `meetings/${MEETING}`], ["POST", `meetings/${MEETING}/add`, { tasks: [], items: [] }],
    ["GET", `meetings/${MEETING}/links`], ["POST", `meetings/${MEETING}/links`, { include_notes: true, days: 7 }], ["DELETE", `links/${id}`], ["PATCH", `items/${id}`, { answer: "x" }], ["DELETE", `items/${id}`],
    ["PATCH", `people/${people.member}`, { role: "owner" }], ["DELETE", `people/${people.member}`, { hand_to: null }], ["GET", "invitations"], ["POST", "invitations", { role: "member", email: null, days: 7 }], ["DELETE", `invitations/${id}`],
    ["POST", "search", { query: "budget" }], ["GET", "draft"], ["PUT", "draft", {}], ["DELETE", "draft"], ["POST", "notifications"], ["POST", "extract", { notes: "x", meeting_date: "2026-12-16" }], ["POST", "transcribe", new Uint8Array(20)],
  ];
  for (const [method, route, body] of requests) {
    assert.equal((await call(null, method, route, body)).status, 401, `visitor ${method} ${route}`);
    for (const who of ["outsider", "removed"] as const) assert.equal((await call(who, method, route, body)).status, 403, `${who} ${method} ${route}`);
  }
  for (const [method, route, body] of [["GET", "account"], ["DELETE", "account"], ["GET", "workspaces"], ["POST", "workspaces", { name: "x" }], ["PATCH", `workspaces/${workspace}`, { name: "x" }], ["DELETE", `workspaces/${workspace}`, { name: "Team A" }], ["GET", "calendar"], ["POST", "calendar"]] as [string, string, unknown?][])
    assert.equal((await call(null, method, route, body)).status, 401, `visitor ${method} ${route}`);
  assert.equal((await call("outsider", "PATCH", `workspaces/${workspace}`, { name: "x" })).status, 404);
  assert.equal((await call("outsider", "DELETE", `workspaces/${workspace}`, { name: "Team A" })).status, 403);
});

test("members cannot use what is meant for admins", async () => {
  const id = await taskId("Send the budget");
  for (const [method, route, body] of [
    ["POST", "meetings", {}], ["PATCH", `meetings/${MEETING}`, { title: "x" }], ["DELETE", `meetings/${MEETING}`], ["POST", `meetings/${MEETING}/add`, { tasks: [], items: [] }], ["GET", `meetings/${MEETING}/links`],
    ["POST", `meetings/${MEETING}/links`, { include_notes: true, days: 7 }], ["PATCH", `people/${people.member}`, { role: "owner" }], ["DELETE", `people/${people.other}`, { hand_to: null }], ["GET", "invitations"],
    ["POST", "invitations", { role: "member", email: null, days: 7 }], ["GET", "draft"], ["PUT", "draft", {}], ["POST", "extract", { notes: "x", meeting_date: "2026-12-16" }], ["POST", "transcribe", new Uint8Array(20)],
    ["PATCH", `tasks/${id}`, { title: "x" }], ["PATCH", `tasks/${id}`, { owner_id: people.other }], ["PATCH", `tasks/${id}`, { deadline: "2030-01-01" }], ["POST", "tasks", { title: "x", owner_id: people.other }], ["POST", `requests/${id}`, { approve: true }],
  ] as [string, string, unknown?][])
    assert.equal((await call("member", method, route, body)).status, 403, `${method} ${route}`);
  assert.equal((await call("member", "DELETE", `tasks/${id}`)).status, 404);
  assert.equal((await call("other", "PATCH", `tasks/${id}`, { status: "completed" })).status, 404);
  assert.deepEqual((await call("other", "GET", `tasks/${id}`)).body, { comments: [], events: [] });
});

test("the lists carry no notes, and a member gets only their own tasks and nobody's address", async () => {
  for (const who of ["admin", "member", "other"] as const) {
    const { text } = await call(who, "GET", "data");
    assert.ok(!text.includes("original_notes") && !text.includes("Rahul will send"));
  }
  const member = (await call("member", "GET", "data")).body as { profiles: { email: string | null }[]; meetings: object[]; items: object[] };
  assert.deepEqual(member.profiles.map((p) => p.email).filter(Boolean), ["member@example.com"]);
  assert.deepEqual([member.meetings.length, member.items.length], [1, 2]);
  assert.equal(((await call("member", "GET", "tasks")).body as object[]).length, 1);
  assert.equal(((await call("other", "GET", "tasks")).body as object[]).length, 0);
  assert.deepEqual(((await call("outsider", "GET", "workspaces")).body as { name: string }[]).map((w) => w.name), ["Team B"]);
});

test("notes open for admins, and for others only when the meeting allows it", async () => {
  const notes = async (who: "admin" | "member" | "other") => ((await call(who, "GET", `meetings/${MEETING}`)).body as { notes: string | null }).notes;
  assert.equal(await notes("admin"), NOTES);
  assert.deepEqual([await notes("member"), await notes("other")], [null, null]);
  assert.equal((await call("admin", "PATCH", `meetings/${MEETING}`, { notes_access: "present" })).status, 204);
  assert.deepEqual([await notes("member"), await notes("other")], [null, NOTES]);
  assert.equal((await call("admin", "PATCH", `meetings/${MEETING}`, { notes_access: "admins", people: [] })).status, 204);
  assert.deepEqual([await notes("other"), ((await call("admin", "GET", `meetings/${MEETING}`)).body as { people: string[] }).people], [null, []]);
});

test("a task goes from assigned, through a new date, to done, and its history shows it", async () => {
  const id = await taskId("Send the budget");
  assert.equal((await call("member", "PATCH", `tasks/${id}`, { accepted: true })).status, 204);
  assert.equal((await call("member", "PATCH", `tasks/${id}`, { status: "blocked" })).status, 400);
  assert.equal((await call("member", "PATCH", `tasks/${id}`, { status: "blocked", blocked_reason: "Bank is closed" })).status, 204);
  assert.equal((await call("member", "POST", `tasks/${id}/comments`, { body: "Half done" })).status, 204);
  assert.equal((await call("member", "POST", `tasks/${id}/requests`, { kind: "new_date", new_deadline: "2026-12-28", reason: "Holiday" })).status, 204);
  assert.equal((await call("member", "POST", `tasks/${id}/requests`, { kind: "not_mine", reason: "x" })).status, 409);
  const admin = (await call("admin", "GET", "data")).body as { requests: { id: string }[]; notifications: { kind: string }[] };
  assert.deepEqual(admin.notifications.map((n) => n.kind).sort(), ["comment", "request"]);
  assert.equal((await call("admin", "POST", `requests/${admin.requests[0].id}`, { approve: true })).status, 204);
  assert.equal((await call("member", "PATCH", `tasks/${id}`, { status: "completed" })).status, 204);
  const [task] = (await call("member", "GET", "tasks")).body as { deadline: string; date_changes: number; completed_at: string; blocked_reason: string }[];
  assert.deepEqual([task.deadline, task.date_changes, Boolean(task.completed_at), task.blocked_reason], ["2026-12-28", 1, true, ""]);
  const { comments, events } = (await call("member", "GET", `tasks/${id}`)).body as { comments: { body: string }[]; events: { field: string; new_value: string }[] };
  assert.equal(comments[0].body, "Half done");
  assert.deepEqual(events.map((e) => [e.field, e.new_value]), [["created", null], ["status", "blocked: Bank is closed"], ["deadline", "2026-12-28"], ["status", "completed"]]);
  assert.equal((await call("member", "POST", "notifications")).status, 204);
  assert.ok(((await call("member", "GET", "data")).body as { notifications: { read_at: string }[] }).notifications.every((n) => n.read_at));
});

test("drafts belong to one person, and are cleared once the meeting is saved", async () => {
  assert.equal((await call("admin", "PUT", "draft", { notes: "first" })).status, 204);
  assert.equal((await call("admin", "PUT", "draft", { notes: "second" })).status, 204);
  assert.deepEqual((await call("admin", "GET", "draft")).body, { notes: "second" });
  assert.equal((await call("owner", "GET", "draft")).body, null);
  const meeting = { id: crypto.randomUUID(), title: "No tasks", meeting_date: "2026-12-17", summary: "", notes_access: "admins", people: [], original_notes: "", tasks: [], items: [] };
  assert.equal((await call("admin", "POST", "meetings", meeting)).status, 201);
  assert.equal((await call("admin", "GET", "draft")).body, null);
  assert.equal((await call("admin", "POST", "meetings", meeting)).status, 201); // sent twice, saved once
  assert.equal((await backend.rows("select 1 from public.meetings where title = 'No tasks'")).length, 1);
  assert.equal((await call("admin", "DELETE", `meetings/${meeting.id}`)).status, 204);
  assert.equal((await call("admin", "DELETE", `meetings/${meeting.id}`)).status, 404);
});

test("the newest comments are shown when there are very many", async () => {
  const id = (((await call("admin", "POST", "tasks", { title: "Long talk" })).body) as { id: string }).id;
  await backend.rows("alter table public.task_comments disable trigger user");
  await backend.rows("insert into public.task_comments (task_id, workspace_id, body, created_at) select $1, $2, 'comment ' || n, now() - interval '1 day' + n * interval '1 second' from generate_series(1, 500) n", [id, workspace]);
  await backend.rows("alter table public.task_comments enable trigger user");
  assert.equal((await call("admin", "POST", `tasks/${id}/comments`, { body: "the newest" })).status, 204);
  const { comments } = (await call("admin", "GET", `tasks/${id}`)).body as { comments: { body: string }[] };
  assert.deepEqual([comments.length, comments[0].body, comments.at(-1)!.body], [500, "comment 2", "the newest"]);
  assert.equal((await call("admin", "DELETE", `tasks/${id}`)).status, 204);
});

test("recap and invitation links work without an account until they are cancelled", async () => {
  const { token } = (await call("admin", "POST", `meetings/${MEETING}/links`, { include_notes: false, days: 7 })).body as { token: string };
  const recap = await call(null, "POST", "recap", { token });
  assert.equal(recap.status, 200);
  assert.ok(recap.text.includes("Send the budget") && !recap.text.includes("Rahul will send") && !recap.text.includes("@example.com"));
  const [link] = (await call("admin", "GET", `meetings/${MEETING}/links`)).body as { id: string }[];
  assert.equal((await call("admin", "DELETE", `links/${link.id}`)).status, 204);
  assert.equal((await call(null, "POST", "recap", { token })).status, 404);
  assert.equal((await call(null, "POST", "recap", { token: "' or 1=1" })).status, 400);

  const invitation = ((await call("admin", "POST", "invitations", { role: "member", email: null, days: 1 })).body as { token: string }).token;
  assert.deepEqual((await call(null, "POST", "invitations/preview", { token: invitation })).body, { workspace: "Team A", role: "member", for_address: false });
  const [open] = ((await call("admin", "GET", "invitations")).body as { id: string; email: string | null }[]).slice(-1);
  assert.equal((await call("admin", "DELETE", `invitations/${open.id}`)).status, 204);
  assert.equal((await call(null, "POST", "invitations/preview", { token: invitation })).status, 404);
  assert.equal((await call("outsider", "POST", "invitations/accept", { token: invitation })).status, 400);
});

test("a calendar app can read one person's deadlines, and nothing after the link is removed", async () => {
  await call("admin", "POST", "tasks", { title: "Pay, the; rent", owner_id: people.member, deadline: "2027-01-05" });
  const { token } = (await call("member", "POST", "calendar")).body as { token: string };
  const feed = await call(null, "GET", `calendar/${token}.ics`);
  assert.match(feed.text, /SUMMARY:Pay\\, the\\; rent/);
  assert.equal((await call("member", "DELETE", "calendar")).status, 204);
  assert.equal((await call(null, "GET", `calendar/${token}.ics`)).status, 404);
  assert.equal((await call(null, "GET", "calendar/nope")).status, 404);
});

test("notes are read with the simple rules when there is no AI, and the reply says so", async () => {
  const { status, body } = await call("admin", "POST", "extract", { notes: NOTES, meeting_date: "2026-12-16" });
  const reading = body as { tasks: { title: string; deadline: string }[]; items: { kind: string; body: string; in_notes: boolean }[]; engine: string };
  assert.equal(status, 200);
  assert.deepEqual(reading.tasks.map((t) => [t.title, t.deadline]), [["Send the budget", "2026-12-18"]]);
  assert.deepEqual(reading.items, [
    { kind: "decision", body: "Launch in March.", source_context: "Decision: launch in March.", in_notes: true },
    { kind: "question", body: "Who hosts the demo?", source_context: "Open question: who hosts the demo?", in_notes: true },
  ]);
  assert.equal(reading.engine, "rule-based");
});

test("past the daily limit the rules take over; past the minute limit the request waits", async () => {
  await backend.rows("update private.usage set used = 40 where key like 'text:user:%'");
  const limited = (await call("admin", "POST", "extract", { notes: NOTES, meeting_date: "2026-12-16" })).body as { warning: string; tasks: object[] };
  assert.match(limited.warning, /today's limit.*Simple rules/);
  assert.equal(limited.tasks.length, 1);
  await backend.rows("update private.usage set used = 20 where key like 'ai:minute:%'");
  assert.equal((await call("admin", "POST", "extract", { notes: NOTES, meeting_date: "2026-12-16" })).status, 429);
});

test("bad input is refused with a plain message", async () => {
  const id = await taskId("Send the budget");
  for (const [method, route, body] of [
    ["PATCH", `tasks/${id}`, {}], ["PATCH", `tasks/${id}`, { deadline: "2026-02-31" }], ["PATCH", `tasks/${id}`, { status: "bogus" }], ["PATCH", `tasks/${id}`, { date_changes: 0 }], ["PATCH", "tasks/not-an-id", { status: "pending" }],
    ["POST", "tasks", { title: " " }], ["POST", "extract", { notes: "", meeting_date: "2026-12-16" }], ["POST", "extract", { notes: "x".repeat(50_001), meeting_date: "2026-12-16" }], ["POST", "search", { query: " " }],
    ["POST", "invitations", { role: "owner", email: null, days: 7 }], ["POST", "invitations", { role: "admin", email: null, days: 7 }], ["POST", "invitations", { role: "member", email: "nope", days: 7 }], ["PATCH", `meetings/${MEETING}`, {}],
    ["GET", "tasks?from=-1"], ["PATCH", "account", { time_zone: "Nowhere/Land" }], ["PATCH", "account", { full_name: " " }], ["PATCH", "account", { role: "admin" }], ["DELETE", `workspaces/${workspace}`, { name: "wrong" }],
  ] as [string, string, unknown?][]) {
    const reply = await call(route.startsWith("workspaces") ? "owner" : "admin", method, route, body);
    assert.equal(reply.status, 400, `${method} ${route} ${JSON.stringify(body)?.slice(0, 80)}`);
    assert.equal(typeof (reply.body as { error: string }).error, "string");
  }
  assert.equal((await call("admin", "GET", "data", undefined, { "x-workspace": "nope" })).status, 400);
  assert.equal((await call("admin", "POST", "extract", { notes: "x", meeting_date: "2026-12-16" }, { "content-length": "9000000" })).status, 413);
});

test("characters the database cannot store are dropped, and whole emoji are kept", async () => {
  const saved = await call("owner", "POST", "tasks", { title: "Send\u0000 the \ud83d plan 🎉" });
  assert.equal(saved.status, 201, saved.text);
  const tasks = JSON.parse((await call("owner", "GET", "tasks")).text) as { title: string }[];
  assert.ok(tasks.some((t) => t.title === "Send the  plan 🎉"));
});

test("search accepts any characters", async () => {
  for (const query of ["C:\\reports\\budget", "it's", "a & | ! ( ) : * <->", "'", "\\", "%_", "{{x}}", "\"quoted\"", "E'x':*"]) {
    const reply = await call("owner", "POST", "search", { query });
    assert.equal(reply.status, 200, `${query}: ${reply.text}`);
  }
  assert.ok((JSON.parse((await call("owner", "POST", "search", { query: "send\\budget" })).text) as unknown[]).length > 0);
});

test("a database failure gives the browser a request id, not the details, and private text is never logged", async () => {
  await backend.db.exec("alter table public.meeting_items rename to renamed_items");
  const { status, text, body } = await call("admin", "GET", "data");
  await backend.db.exec("alter table public.renamed_items rename to meeting_items");
  assert.equal(status, 500);
  assert.ok(!text.includes("meeting_items"));
  const { request_id } = body as { request_id: string };
  assert.match(request_id, /^[0-9a-f-]{36}$/);
  assert.ok(logs.some((l) => l.includes(request_id)));
  assert.ok(!/budget|example\.com|Bearer/i.test(logs.join("\n")));
});

test("health reports whether the database answers", async () => {
  assert.deepEqual((await call(null, "GET", "health")).body, { ok: true });
});

test("someone can leave, and an owner can delete the workspace by typing its name", async () => {
  assert.equal((await call("other", "DELETE", `people/${people.other}`, { hand_to: null })).status, 204);
  assert.equal((await call("other", "GET", "data")).status, 403);
  assert.equal((await call("owner", "DELETE", `people/${people.owner}`, { hand_to: null })).status, 400);
  assert.equal((await call("owner", "DELETE", `workspaces/${workspace}`, { name: "Team A" })).status, 204);
  assert.equal((await call("admin", "GET", "data")).status, 403);
  assert.equal((await call("member", "DELETE", "account")).status, 204);
  assert.equal((await call("member", "GET", "account")).status, 401);
  await backend.db.close();
});
