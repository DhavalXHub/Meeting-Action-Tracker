#!/usr/bin/env bash
# Moves the live database to the current structure, in three steps that must be run in order:
#   backup    saves the live database to backups/ (never committed)
#   rehearse  restores that backup into a private local Postgres, migrates the copy and compares every old row
#   apply     migrates the live database in one transaction, which is undone if any old row changed
#   undo      puts back the tables from a named backup, losing work saved since then
# Needs SUPABASE_DB_URL in .env.local and PG_BIN, the bin folder of PostgreSQL 17 or newer.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PG_BIN:?Set PG_BIN to the bin folder of PostgreSQL}"
PATH="$PG_BIN:$PATH"
export PGCLIENTENCODING=UTF8 PGCONNECT_TIMEOUT=20
PORT="${REHEARSAL_PORT:-54329}"
LOCAL="host=127.0.0.1 port=$PORT user=postgres"
TABLES="public.profiles public.meetings public.tasks public.admin_emails auth.users"
# Passed as a setting so that the oldest admin is not guessed when an owner was chosen.
setting() { { grep -E "^$1=" .env.local || true; } | tail -1 | cut -d= -f2- | tr -d "\"'\r"; }
LIVE="${SUPABASE_DB_URL:-$(setting SUPABASE_DB_URL)}"
OWNER="${FIRST_WORKSPACE_OWNER_EMAIL:-$(setting FIRST_WORKSPACE_OWNER_EMAIL)}"
latest() { { ls -1t backups/*.dump 2>/dev/null || true; } | head -1; }

# Which migrations are still missing, judged by what each one creates.
pending() {
  local db="$1"
  [ "$(psql "$db" -XAtc "select to_regprocedure('public.keep_one_admin()') is not null or to_regclass('public.workspaces') is not null")" = t ] || echo supabase/migrations/20261224000000_admin_safety.sql
  [ "$(psql "$db" -XAtc "select to_regclass('public.workspaces') is not null")" = t ] || echo supabase/migrations/20261225000000_workspaces.sql
  [ "$(psql "$db" -XAtc "select to_regclass('public.meeting_items') is not null")" = t ] || echo supabase/migrations/20261225010000_follow_through.sql
}

# One transaction: remember every old row, migrate, compare, and fail (undoing everything) on any difference.
migrate() {
  local db="$1" files script
  files="$(pending "$db")"
  if [ -z "$files" ]; then echo "Nothing to migrate."; return; fi
  echo "Migrating with:"; echo "$files" | sed 's/^/  /'
  script="$(mktemp)"
  {
    echo "\\set ON_ERROR_STOP on"
    echo "begin; set local lock_timeout = '10s';"
    echo "set local app.first_owner = :'owner';"
    echo "lock table public.profiles, public.meetings, public.tasks in share row exclusive mode;"
    echo "create temp table before_rows on commit drop as"
    for t in public.profiles public.meetings public.tasks public.admin_emails; do echo "select '$t' as source, to_jsonb(x) as old_row from $t x union all"; done
    echo "select 'auth.users', jsonb_build_object('id', id, 'email', email) from auth.users;"
    for f in $files; do cat "$f"; echo; done
    cat <<'SQL'
create temp table after_rows on commit drop as
  select 'public.profiles' as source, to_jsonb(x) as new_row from public.profiles x union all select 'public.meetings', to_jsonb(x) from public.meetings x
  union all select 'public.tasks', to_jsonb(x) from public.tasks x union all select 'public.admin_emails', to_jsonb(x) from public.admin_emails x
  union all select 'auth.users', jsonb_build_object('id', id, 'email', email) from auth.users;
do $$
declare v_lost integer; v_extra integer;
begin
  -- Every old value must still be there; new columns are allowed.
  select count(*) into v_lost from before_rows b where not exists (
    select 1 from after_rows a where a.source = b.source and coalesce(a.new_row->>'id', a.new_row->>'email') = coalesce(b.old_row->>'id', b.old_row->>'email') and a.new_row @> b.old_row);
  select (select count(*) from after_rows) - (select count(*) from before_rows) into v_extra;
  if v_lost > 0 or v_extra <> 0 then raise exception 'Stopped: % old rows changed and the total moved by %. Nothing was saved.', v_lost, v_extra; end if;
end $$;
select b.source as table, count(*) as rows_before, (select count(*) from after_rows a where a.source = b.source) as rows_after from before_rows b group by 1 order by 1;
select role, count(*) as people from public.memberships group by role order by role;
SQL
    echo "commit;"
  } > "$script"
  psql "$db" -Xq -v owner="$OWNER" -f "$script"
  rm -f "$script"
}

start_local() {
  WORK="$(mktemp -d)"
  initdb -D "$WORK/data" -U postgres -A trust -E UTF8 --locale=C > /dev/null
  pg_ctl -D "$WORK/data" -o "-p $PORT -c listen_addresses=127.0.0.1" -l "$WORK/log" -w start > /dev/null
  trap 'pg_ctl -D "$WORK/data" -m fast stop > /dev/null; rm -rf "$WORK"' EXIT
}

case "${1:-}" in
  backup)
    : "${LIVE:?SUPABASE_DB_URL is empty in .env.local}"
    mkdir -p backups
    file="backups/$(date -u +%Y%m%dT%H%M%SZ).dump"
    pg_dump "$LIVE" --format=custom --no-owner --schema=public --schema=auth --file="$file"
    pg_restore --list "$file" > /dev/null
    echo "Saved $file ($(wc -c < "$file") bytes). It holds personal data, so keep it private."
    ;;
  rehearse)
    file="${2:-$(latest)}"; : "${file:?Run backup first}"
    start_local
    psql "$LOCAL dbname=postgres" -Xq -c "create database copy" -c "create role anon" -c "create role authenticated" -c "create role service_role" -c "create role supabase_auth_admin" -c "create role dashboard_user" -c "create role supabase_admin"
    psql "$LOCAL dbname=copy" -Xq -c "drop schema public" -c "create schema extensions" -c "create extension pgcrypto schema extensions" -c 'create extension "uuid-ossp" schema extensions'
    # Some of Supabase's own objects cannot be restored elsewhere; the comparison below shows whether ours were.
    pg_restore --no-owner --dbname="$LOCAL dbname=copy" "$file" 2> "$WORK/restore.log" || { echo "Notes from the restore:"; grep -E "^pg_restore: error" "$WORK/restore.log" | head -5; }
    for t in $TABLES; do echo "$t: $(psql "$LOCAL dbname=copy" -XAtc "select count(*) from $t") rows in the copy"; done
    migrate "$LOCAL dbname=copy"
    [ -z "$(pending "$LOCAL dbname=copy")" ]
    touch "$file.rehearsed"
    echo "Rehearsal passed for $file."
    ;;
  apply)
    : "${LIVE:?SUPABASE_DB_URL is empty in .env.local}"
    file="$(latest)"; : "${file:?Run backup first}"
    [ -e "$file.rehearsed" ] || { echo "Run rehearse first."; exit 1; }
    [ -n "$(find "$file" -mmin -120)" ] || { echo "The backup is over two hours old. Run backup and rehearse again."; exit 1; }
    migrate "$LIVE"
    ;;
  undo)
    : "${LIVE:?SUPABASE_DB_URL is empty in .env.local}"
    file="${2:?Name the backup to go back to}"
    [ "${3:-}" = "--lose-newer-work" ] || { echo "This deletes everything saved since $file. Add --lose-newer-work to go ahead."; exit 1; }
    script="$(mktemp)"
    {
      echo "\\set ON_ERROR_STOP on"
      echo "begin;"
      echo "do \$\$ begin if to_regclass('cron.job') is not null then perform cron.unschedule(jobname) from cron.job where jobname = 'send-reminders'; end if; end \$\$;"
      echo "drop schema if exists private cascade; drop schema if exists public cascade; create schema public;"
      echo "grant usage on schema public to anon, authenticated, service_role;"
      pg_restore --no-owner --schema=public --file=- "$file" | grep -vE '^(CREATE SCHEMA|ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin)'
      echo "create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();"
      echo "do \$\$ begin if to_regproc('public.handle_email_confirmed') is not null then execute 'create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null) execute function public.handle_email_confirmed()'; end if; end \$\$;"
      echo "commit;"
    } > "$script"
    psql "$LIVE" -Xq -f "$script"
    rm -f "$script"
    echo "Back to $file."
    ;;
  *) sed -n '2,7p' "$0"; exit 1 ;;
esac
