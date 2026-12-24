import "server-only";
import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Role } from "./types";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const Id = z.string().uuid();
function parseId(value: string | null | undefined): string {
  const id = Id.safeParse(value);
  if (!id.success) throw new HttpError(400, "That id is not valid");
  return id.data;
}

// Text copied from PDFs can hold characters the database cannot store: NUL, and halves of an emoji.
const UNSTORABLE = /\0|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text, (_key, value) => (typeof value === "string" ? value.replace(UNSTORABLE, "") : value));
  } catch {
    return null;
  }
}

/** Reads and checks a JSON body, or throws a 400 with the first problem. */
export async function readBody<T extends z.ZodType>(req: Request, schema: T, maxBytes = 1_000_000): Promise<z.output<T>> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new HttpError(413, "This is too long to send");
  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes) throw new HttpError(413, "This is too long to send");
  const parsed = schema.safeParse(parseJson(text));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const tooLong = issue?.code === "too_big" && issue.origin === "string" && issue.message.startsWith("Too big");
    throw new HttpError(400, tooLong ? `This is too long (${issue.maximum} characters at most)` : (issue?.message ?? "The request is not valid"));
  }
  return parsed.data;
}

const UNEXPECTED = "Something went wrong on our side. Please try again.";

type DbError = { code?: string; message: string };
/** A failed query. The browser gets a general message; the details stay in the server log. */
export class DatabaseError extends HttpError {
  constructor(public details: DbError) {
    const code = details.code ?? "";
    const [status, message]: [number, string] =
      code === "P0001" ? [400, details.message] // raised by our own database functions, in plain words
      : code === "42501" ? [403, "You do not have permission to do this"]
      : code === "23505" ? [409, "This already exists"]
      : /^2[23]/.test(code) ? [400, "Some of the values are not valid"]
      : [500, UNEXPECTED];
    super(status, message);
  }
}

/** The result of a query, or an error the browser can be shown. */
export async function run<T>(query: PromiseLike<{ data: T; error: DbError | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new DatabaseError(error);
  return data;
}
/** For changes: no row means it is gone, or not this person's to change. */
export async function mustChange(query: PromiseLike<{ data: unknown[] | null; error: DbError | null }>, what: string): Promise<Response> {
  if (!(await run(query))?.length) throw new HttpError(404, `This ${what} no longer exists, or is not yours to change`);
  return done();
}
export const done = () => new Response(null, { status: 204 });

const PAGE = 1_000;
/** Supabase returns at most 1,000 rows per request, so longer lists are read page by page. */
export async function readAll(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: DbError | null }>, max = 20_000): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; from < max; from += PAGE) {
    const data = await run(page(from, Math.min(from + PAGE, max) - 1));
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
/** With a user's token every query is also checked by the database's own rules. Never uses a higher key. */
function database(token?: string): SupabaseClient {
  if (!URL_ || !ANON) throw new HttpError(503, "Accounts are not set up on this server");
  return createClient(URL_, ANON, {
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Limits are counted against a hash, so addresses are not stored. */
export const addressHash = (req: Request) =>
  createHash("sha256").update(`${ANON}:${req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"}`).digest("hex");

type RouteContext = { params: Promise<{ id?: string }> };
type Public = { req: Request; db: SupabaseClient; id: string };
type SignedIn = Public & { userId: string };
type InWorkspace = SignedIn & { workspace: string; role: Role };
type Handler<T> = (context: T) => Promise<unknown>;

function route<T extends Public>(prepare: (req: Request) => Promise<Omit<T, "id">>, handler: Handler<T>) {
  return async (req: Request, ctx?: RouteContext): Promise<Response> => {
    try {
      const base = await prepare(req);
      const params = await ctx?.params;
      const id = params && "id" in params ? parseId(params.id) : "";
      const result = await handler({ ...base, id } as T);
      return result instanceof Response ? result : Response.json(result ?? null);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

async function signedInUser(req: Request): Promise<Omit<SignedIn, "id">> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Not signed in");
  const db = database(token);
  // Asks Supabase whether the token is genuine and still valid. Nothing the browser says about itself is trusted.
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Your session has ended. Sign in again.");
  return { req, db, userId: data.user.id };
}

export const forEveryone = (handler: Handler<Public>) => route<Public>(async (req) => ({ req, db: database() }), handler);
export const forSignedIn = (handler: Handler<SignedIn>) => route<SignedIn>(signedInUser, handler);

/** The browser names a workspace; the database says whether this user is in it, and in which role. */
function inWorkspace(handler: Handler<InWorkspace>, managersOnly: boolean) {
  return route<InWorkspace>(async (req) => {
    const user = await signedInUser(req);
    const workspace = parseId(req.headers.get("x-workspace"));
    const membership = await run(user.db.from("memberships").select("role").eq("workspace_id", workspace).eq("user_id", user.userId).maybeSingle());
    if (!membership) throw new HttpError(403, "You are not in this workspace");
    if (managersOnly && membership.role === "member") throw new HttpError(403, "Only admins can do this");
    return { ...user, workspace, role: membership.role as Role };
  }, handler);
}
export const forMembers = (handler: Handler<InWorkspace>) => inWorkspace(handler, false);
export const forAdmins = (handler: Handler<InWorkspace>) => inWorkspace(handler, true);

function errorResponse(e: unknown): Response {
  if (e instanceof HttpError && e.status < 500 && !(e instanceof DatabaseError)) return Response.json({ error: e.message }, { status: e.status });
  const request_id = crypto.randomUUID();
  if (e instanceof DatabaseError) console.error(JSON.stringify({ request_id, code: e.details.code, message: e.details.message }));
  else console.error(JSON.stringify({ request_id, error: e instanceof Error ? e.stack : String(e) }));
  return Response.json({ error: e instanceof HttpError ? e.message : UNEXPECTED, request_id }, { status: e instanceof HttpError ? e.status : 500 });
}
