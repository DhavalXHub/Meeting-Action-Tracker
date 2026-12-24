import "./server-only-stub";
import { test, mock, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
delete process.env.NEXT_PUBLIC_LOCAL_DEMO;

const USER = "00000000-0000-4000-8000-0000000000b1";
const MEETING = "00000000-0000-4000-8000-0000000000e1";
const TASK = "00000000-0000-4000-8000-0000000000f1";
let role = "employee";
let calls: URL[] = [];
let table: () => Response = () => Response.json([]);

beforeEach(() => {
  calls = [];
  table = () => Response.json([]);
  mock.method(console, "error", () => {});
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(url);
    if (url.pathname === "/auth/v1/user") return Response.json({ id: USER, aud: "authenticated", email: "a@example.com" });
    if (url.pathname === "/rest/v1/profiles" && url.searchParams.get("select") === "role") return Response.json({ role });
    return table();
  });
});
afterEach(() => mock.restoreAll());

const request = (path: string, init: RequestInit = {}) =>
  new Request(`http://localhost${path}`, { ...init, headers: { authorization: "Bearer token", "content-type": "application/json" } });
const meetingColumns = () => calls.find((u) => u.pathname === "/rest/v1/meetings")?.searchParams.get("select") ?? "";

test("the meetings list never contains notes; only an admin can open them, one meeting at a time", async () => {
  const list = await import("../src/app/api/meetings/route");
  const one = await import("../src/app/api/meetings/[id]/route");
  const ctx = { params: Promise.resolve({ id: MEETING }) };
  for (role of ["employee", "admin"]) {
    calls = [];
    assert.equal((await list.GET(request("/api/meetings"))).status, 200);
    assert.ok(meetingColumns().includes("title"));
    assert.ok(!meetingColumns().includes("original_notes") && !meetingColumns().includes("*"));
  }
  table = () => Response.json([{ original_notes: "Notes" }]);
  role = "employee";
  assert.equal((await one.GET(request(`/api/meetings/${MEETING}`), ctx)).status, 403);
  role = "admin";
  const res = await one.GET(request(`/api/meetings/${MEETING}`), ctx);
  assert.deepEqual([res.status, await res.json()], [200, { original_notes: "Notes" }]);
});

test("only admins can edit or delete a meeting, and a missing one is reported", async () => {
  const { PATCH, DELETE } = await import("../src/app/api/meetings/[id]/route");
  const ctx = { params: Promise.resolve({ id: MEETING }) };
  const patch = (body: string) => PATCH(request(`/api/meetings/${MEETING}`, { method: "PATCH", body }), ctx);
  const remove = () => DELETE(request(`/api/meetings/${MEETING}`, { method: "DELETE" }), ctx);
  role = "employee";
  assert.deepEqual([(await patch('{"title":"x"}')).status, (await remove()).status], [403, 403]);
  role = "admin";
  assert.deepEqual([(await patch('{"title":"x"}')).status, (await remove()).status], [404, 404]);
  assert.deepEqual([(await patch("{}")).status, (await patch('{"title":" "}')).status], [400, 400]);
  table = () => Response.json([{ id: MEETING }]);
  assert.deepEqual([(await patch('{"title":"x"}')).status, (await remove()).status], [204, 204]);
});

test("only admins can change roles, and the last admin cannot be demoted", async () => {
  const { PATCH } = await import("../src/app/api/profiles/[id]/route");
  const demote = () => PATCH(request(`/api/profiles/${USER}`, { method: "PATCH", body: '{"role":"employee"}' }), { params: Promise.resolve({ id: USER }) });
  role = "employee";
  assert.equal((await demote()).status, 403);
  role = "admin";
  assert.equal((await demote()).status, 400);
  table = () => Response.json([{ id: USER }]);
  assert.equal((await demote()).status, 204);
});

test("lists longer than one database page are read in full", async () => {
  const { GET } = await import("../src/app/api/tasks/route");
  let page = 0;
  table = () => Response.json(Array.from({ length: page++ === 0 ? 1_000 : 5 }, (_, i) => ({ id: `${page}-${i}` })));
  assert.equal((await (await GET(request("/api/tasks"))).json()).length, 1_005);
});

test("database errors are not shown to the browser, but carry a request id", async () => {
  const { GET } = await import("../src/app/api/tasks/route");
  table = () => Response.json({ message: 'relation "secret_table" does not exist', code: "42P01" }, { status: 400 });
  const res = await GET(request("/api/tasks"));
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.ok(!JSON.stringify(body).includes("secret_table"));
  assert.match(body.request_id, /^[0-9a-f-]{36}$/);
});

test("requests without a token are refused", async () => {
  const { GET } = await import("../src/app/api/tasks/route");
  assert.equal((await GET(new Request("http://localhost/api/tasks"))).status, 401);
});

test("employees cannot create meetings, delete tasks, extract, or edit more than status", async () => {
  role = "employee";
  const meetings = await import("../src/app/api/meetings/route");
  const extract = await import("../src/app/api/extract/route");
  const byId = await import("../src/app/api/tasks/[id]/route");
  const ctx = { params: Promise.resolve({ id: TASK }) };
  assert.equal((await meetings.POST(request("/api/meetings", { method: "POST", body: "{}" }))).status, 403);
  assert.equal((await extract.POST(request("/api/extract", { method: "POST", body: "{}" }))).status, 403);
  assert.equal((await byId.DELETE(request(`/api/tasks/${TASK}`, { method: "DELETE" }), ctx)).status, 403);
  assert.equal((await byId.PATCH(request(`/api/tasks/${TASK}`, { method: "PATCH", body: '{"title":"x"}' }), ctx)).status, 403);
});

test("extraction is limited per user, whatever address the request claims to come from", async () => {
  role = "admin";
  const { POST } = await import("../src/app/api/extract/route");
  let last = 0;
  for (let i = 0; i < 21; i++) {
    const req = request("/api/extract", { method: "POST", body: "{}" });
    req.headers.set("x-forwarded-for", `10.0.0.${i}`);
    last = (await POST(req)).status;
  }
  assert.equal(last, 429);
});
