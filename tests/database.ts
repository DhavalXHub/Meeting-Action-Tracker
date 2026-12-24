// Builds an in-process Postgres (PGlite) from the real migrations, never the live database.
// Only the Supabase-provided pieces are shimmed: the auth schema, auth.uid() and the API roles.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const FOLDER = join(process.cwd(), "supabase", "migrations");
export const migrations = readdirSync(FOLDER).sort().map((name) => ({ name, sql: readFileSync(join(FOLDER, name), "utf8").replace("create extension if not exists pgcrypto;", "") }));

const SHIM = `
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb, email_confirmed_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  -- Supabase grants API roles broad table/function privileges by default; RLS and explicit revokes do the gating.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

/** Stops before the first migration whose name starts with `before`, to test a migration on existing data. */
export async function createDatabase(before = "9") {
  const db = new PGlite();
  await db.exec(SHIM);
  for (const { sql } of migrations.filter((m) => m.name < before)) await db.exec(sql);
  const rows = async (sql: string, params: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, params)).rows;
  /** Runs fn as a signed-in user, or as an anonymous visitor when uid is null. */
  const as = async <T>(uid: string | null, fn: () => Promise<T>): Promise<T> => {
    await db.exec(`set role ${uid ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
    try {
      return await fn();
    } finally {
      await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
    }
  };
  return { db, rows, as };
}
