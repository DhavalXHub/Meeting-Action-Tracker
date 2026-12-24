import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Role } from "./types";

const supabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const Id = z.string().uuid();
export function parseId(value: string): string {
  const id = Id.safeParse(value);
  if (!id.success) throw new HttpError(400, "That id is not valid");
  return id.data;
}

/** Reads and checks a JSON body, or throws a 400 with the first problem. */
export async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "The request is not valid");
  return parsed.data;
}

export type AuthContext = { userId: string; role: Role; db: SupabaseClient };

/**
 * Verifies the Supabase-issued JWT from the Authorization header with Supabase
 * Auth, then loads the role from the database. The returned client carries the
 * user's JWT, so every query is also subject to Row Level Security.
 * Never trusts a user id or role supplied by the client.
 */
export async function requireUser(req: Request, needRole?: Role): Promise<AuthContext> {
  if (!supabaseConfigured()) throw new HttpError(503, "Supabase is not configured on the server");
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Not signed in");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Session expired or invalid. Please sign in again.");
  const { data: profile, error: pErr } = await db.from("profiles").select("role").eq("id", data.user.id).single();
  if (pErr || !profile) throw new HttpError(403, "No profile found for this account");
  const role = profile.role as Role;
  if (needRole && role !== needRole) throw new HttpError(403, "You do not have permission to do this");
  return { userId: data.user.id, role, db };
}

const UNEXPECTED = "Something went wrong on our side. Please try again.";

/** A failed query. The browser gets a general message; the details stay in the server log. */
export class DatabaseError extends HttpError {
  constructor(public details: { code?: string; message: string }) {
    const code = details.code ?? "";
    const [status, message]: [number, string] =
      code === "42501"
        ? [403, "You do not have permission to do this"]
        : /^2[23]/.test(code)
          ? [400, "Some of the values are not valid"]
          : [500, UNEXPECTED];
    super(status, message);
  }
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError && !(e instanceof DatabaseError)) return Response.json({ error: e.message }, { status: e.status });
  const request_id = crypto.randomUUID();
  if (e instanceof DatabaseError) {
    console.error(JSON.stringify({ request_id, code: e.details.code, message: e.details.message }));
    return Response.json({ error: e.message, request_id }, { status: e.status });
  }
  console.error(request_id, e);
  return Response.json({ error: UNEXPECTED, request_id }, { status: 500 });
}

// Best-effort per-instance rate limit for the extraction endpoint.
const hits = new Map<string, { n: number; t: number }>();
export function rateLimit(key: string, max = 20, windowMs = 60_000) {
  const now = Date.now();
  if (hits.size > 5_000) for (const [k, v] of hits) if (now - v.t > windowMs) hits.delete(k);
  const h = hits.get(key);
  if (!h || now - h.t > windowMs) hits.set(key, { n: 1, t: now });
  else if (++h.n > max) throw new HttpError(429, "Too many requests, please wait a minute");
}

const PAGE = 1_000;
const MAX_ROWS = 20_000;
type Page = PromiseLike<{ data: unknown[] | null; error: { code?: string; message: string } | null }>;

/** Supabase returns at most 1,000 rows per request, so longer lists are read page by page. */
export async function readAll(page: (from: number, to: number) => Page): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new DatabaseError(error);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}
