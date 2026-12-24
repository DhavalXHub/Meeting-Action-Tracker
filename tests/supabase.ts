// A stand-in for Supabase: its account and data API, answered by the real migrations in PGlite.
// It covers only what this app uses, and lets tests run the whole path from a request to the database rules.
import type { Transaction } from "@electric-sql/pglite";
import { createDatabase } from "./database";

type User = { id: string; email: string; password: string };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
export const tokenFor = (id: string) => `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: id, exp: 4102444800 })}.${part({ fake: true })}`;
const userOf = (token: string): string | null => {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub ?? null;
  } catch {
    return null;
  }
};

const name = (s: string) => `"${s.replace(/"/g, "")}"`;
const OPERATORS: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };

function where(params: URLSearchParams, values: unknown[]): string {
  const tests: string[] = [];
  for (const [column, test] of params) {
    if (["select", "order", "limit", "offset", "columns", "on_conflict"].includes(column)) continue;
    const [, operator, value] = test.match(/^(\w+)\.(.*)$/s)!;
    if (operator === "is") tests.push(`t.${name(column)} is ${value === "null" ? "null" : "not null"}`);
    else if (operator === "not") tests.push(`t.${name(column)} is not null`);
    else if (operator === "in") {
      values.push(value.slice(1, -1).split(",").map((v) => v.replace(/^"|"$/g, "")));
      tests.push(`t.${name(column)}::text = any ($${values.length})`);
    } else {
      values.push(value);
      tests.push(`t.${name(column)}::text ${OPERATORS[operator]} $${values.length}`);
    }
  }
  return tests.length ? ` where ${tests.join(" and ")}` : "";
}

const columns = (params: URLSearchParams, prefix = "t.") => (params.get("select") ?? "*").split(",").map((c) => (c === "*" ? `${prefix}*` : prefix + name(c))).join(", ");

async function table(tx: Transaction, method: string, target: string, params: URLSearchParams, prefer: string, body: string): Promise<string> {
  const t = `public.${name(target)}`;
  const values: unknown[] = [];
  const wrap = async (sql: string) => (await tx.query<{ out: string }>(`with r as (${sql}) select coalesce(json_agg(r), '[]')::text as out from r`, values)).rows[0].out;
  if (method === "GET") {
    const filter = where(params, values);
    const order = params.get("order")?.split(",").map((o) => {
      const [column, ...rest] = o.split(".");
      return `t.${name(column)} ${rest.includes("desc") ? "desc" : "asc"}`;
    });
    return wrap(`select ${columns(params)} from ${t} t${filter}${order ? ` order by ${order.join(", ")}` : ""} limit ${Math.min(1000, Number(params.get("limit") ?? 1000))} offset ${Number(params.get("offset") ?? 0)}`);
  }
  const back = prefer.includes("return=representation") ? ` returning ${columns(params, "t.")}` : "";
  const run = async (sql: string) => {
    if (back) return wrap(sql + back);
    await tx.query(sql, values);
    return "";
  };
  if (method === "DELETE") return run(`delete from ${t} t${where(params, values)}`);
  values.push(body);
  if (method === "PATCH") {
    const set = Object.keys(JSON.parse(body)).map((k) => `${name(k)} = x.${name(k)}`);
    const filter = where(params, values);
    return run(`update ${t} t set ${set.join(", ")} from json_populate_record(null::${t}, $1::json) x${filter}`);
  }
  const rows = [JSON.parse(body)].flat();
  values[0] = JSON.stringify(rows);
  const cols = Object.keys(rows[0]).map(name);
  const conflict = prefer.includes("merge-duplicates") ? ` on conflict (${params.get("on_conflict")}) do update set ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}` : "";
  return run(`insert into ${t} as t (${cols.join(", ")}) select ${cols.join(", ")} from json_populate_recordset(null::${t}, $1::json)${conflict}`);
}

async function call(tx: Transaction, fn: string, args: Record<string, unknown>): Promise<string> {
  // Looked up as the caller, like the real API; the types come from the function itself.
  const found = await tx.query<{ names: string[]; types: string; set: boolean; result: string; record: boolean }>(
    `select proargnames as names, pg_get_function_identity_arguments(oid) as types, proretset as set, prorettype::regtype::text as result, proretset as record from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`,
    [fn],
  );
  if (!found.rows.length) throw Object.assign(new Error(`Could not find the function public.${fn}`), { code: "PGRST202" });
  const { types, set, result } = found.rows[0];
  const given = types.split(", ").filter(Boolean).filter((a) => a.split(" ")[0] in args);
  const list = given.map((a) => `${a.split(" ")[0]} => a.${a.split(" ")[0]}`).join(", ");
  const from = given.length ? `from json_to_record($1::json) as a(${given.join(", ")})` : "";
  const values = given.length ? [JSON.stringify(args)] : [];
  if (set) return (await tx.query<{ out: string }>(`select coalesce(json_agg(f), '[]')::text as out ${from ? `${from}, lateral` : "from"} public.${name(fn)}(${list}) f`, values)).rows[0].out;
  const { rows } = await tx.query<{ out: string | null }>(`select to_json(public.${name(fn)}(${list}))::text as out ${from}`, values);
  return result === "void" ? "" : (rows[0].out ?? "null");
}

export async function createBackend() {
  const { db, rows } = await createDatabase();
  const users = new Map<string, User>();

  const addUser = async (email: string, fullName: string, password = "a-test-password", id: string = crypto.randomUUID()) => {
    await rows("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, email, JSON.stringify({ full_name: fullName })]);
    users.set(email.toLowerCase(), { id, email, password });
    return id;
  };
  const session = (u: User) => ({ access_token: tokenFor(u.id), refresh_token: u.id, token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: account(u) });
  const account = (u: User) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" });
  const byId = (id: string | null) => [...users.values()].find((u) => u.id === id);

  async function auth(path: string, request: Request, uid: string | null): Promise<Response> {
    const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
    if (path === "settings") return Response.json({ external: { google: true } });
    if (path === "logout") return new Response(null, { status: 204 });
    if (path === "recover") return Response.json({});
    if (path === "signup") {
      if (users.has(body.email.toLowerCase())) return Response.json({ code: 422, error_code: "user_already_exists", msg: "User already registered" }, { status: 422 });
      await addUser(body.email, body.data?.full_name ?? "", body.password);
      return Response.json(session(users.get(body.email.toLowerCase())!));
    }
    if (path === "token") {
      const user = body.refresh_token ? byId(body.refresh_token) : users.get(String(body.email).toLowerCase());
      if (!user || (body.password && body.password !== user.password)) return Response.json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, { status: 400 });
      return Response.json(session(user));
    }
    const user = byId(uid);
    const exists = user && (await rows("select 1 from auth.users where id = $1", [user.id])).length;
    return exists ? Response.json(account(user)) : Response.json({ code: 403, error_code: "user_not_found", msg: "User not found" }, { status: 403 });
  }

  /** Answers one request the way Supabase would. */
  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const uid = userOf((request.headers.get("authorization") ?? "").replace("Bearer ", ""));
    if (url.pathname.startsWith("/auth/v1/")) return auth(url.pathname.slice("/auth/v1/".length), request, uid);
    const target = url.pathname.slice("/rest/v1/".length);
    const body = request.method === "GET" || request.method === "DELETE" ? "" : await request.text();
    try {
      const out = await db.transaction(async (tx) => {
        await tx.exec(`set local role ${uid ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', '${uid && /^[\w-]+$/.test(uid) ? uid : ""}', true);`);
        if (target.startsWith("rpc/")) return call(tx, target.slice(4), body ? JSON.parse(body) : {});
        return table(tx, request.method, target, url.searchParams, request.headers.get("prefer") ?? "", body);
      });
      if (out === "") return new Response(null, { status: 204 });
      if (request.headers.get("accept")?.includes("pgrst.object")) {
        const found = JSON.parse(out);
        if (Array.isArray(found) && found.length !== 1) return Response.json({ code: "PGRST116", message: "Cannot coerce the result to a single JSON object", details: `The result contains ${found.length} rows` }, { status: 406 });
        return Response.json(Array.isArray(found) ? found[0] : found);
      }
      return new Response(out, { headers: { "content-type": "application/json" } });
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      return Response.json({ code: code ?? "XX000", message, details: null, hint: null }, { status: code === "42501" ? 403 : 400 });
    }
  }
  return { db, rows, addUser, handle };
}
