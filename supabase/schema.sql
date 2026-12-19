-- Meeting Action Tracker schema. Run once in the Supabase SQL editor.
-- Then bootstrap the first admin:  insert into public.admin_emails values ('you@example.com');
-- (do this BEFORE that person signs up, or run the UPDATE at the bottom afterwards).

create extension if not exists pgcrypto;

-- Trusted list of admin emails. RLS enabled with no policies = invisible to API clients.
create table if not exists public.admin_emails (email text primary key);
alter table public.admin_emails enable row level security;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  role text not null default 'employee' check (role in ('admin', 'employee')),
  created_at timestamptz not null default now()
);

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  meeting_date date not null,
  original_notes text not null default '' check (char_length(original_notes) <= 50000),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  description text not null default '' check (char_length(description) <= 2000),
  owner_id uuid references public.profiles(id) on delete set null,
  owner_name text check (char_length(owner_name) <= 120),
  deadline date,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  source_context text not null default '' check (char_length(source_context) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tasks_meeting_idx on public.tasks(meeting_id);
create index if not exists tasks_owner_idx on public.tasks(owner_id);
create index if not exists tasks_status_idx on public.tasks(status);
create index if not exists tasks_deadline_idx on public.tasks(deadline);
create index if not exists meetings_date_idx on public.meetings(meeting_date desc);

-- Role helper (security definer so it can read profiles regardless of RLS).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- New sign-ups default to employee unless their email is in admin_emails.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    case when exists (select 1 from public.admin_emails a where lower(a.email) = lower(new.email)) then 'admin' else 'employee' end
  );
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();

-- Employees may change only the status column, never ownership or details.
create or replace function public.guard_task_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.title is distinct from old.title or new.description is distinct from old.description
      or new.owner_id is distinct from old.owner_id or new.owner_name is distinct from old.owner_name
      or new.deadline is distinct from old.deadline or new.priority is distinct from old.priority
      or new.meeting_id is distinct from old.meeting_id or new.source_context is distinct from old.source_context
      or new.created_at is distinct from old.created_at then
      raise exception 'Employees can only update task status' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists tasks_guard on public.tasks;
create trigger tasks_guard before update on public.tasks
  for each row execute function public.guard_task_update();

-- Role changes only by admins (blocks self-promotion even with a crafted request).
create or replace function public.guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() is null only for trusted contexts (SQL editor / service role); anon has no policies.
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Only admins can change roles' using errcode = '42501';
  end if;
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'Immutable profile fields' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.meetings enable row level security;
alter table public.tasks enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists meetings_select on public.meetings;
create policy meetings_select on public.meetings for select to authenticated
  using (public.is_admin() or exists (select 1 from public.tasks t where t.meeting_id = meetings.id and t.owner_id = auth.uid()));
drop policy if exists meetings_admin_write on public.meetings;
create policy meetings_admin_write on public.meetings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated
  using (public.is_admin() or owner_id = auth.uid());
drop policy if exists tasks_admin_insert on public.tasks;
create policy tasks_admin_insert on public.tasks for insert to authenticated
  with check (public.is_admin());
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (public.is_admin() or owner_id = auth.uid())
  with check (public.is_admin() or owner_id = auth.uid());
drop policy if exists tasks_admin_delete on public.tasks;
create policy tasks_admin_delete on public.tasks for delete to authenticated
  using (public.is_admin());

-- Atomic "approve and save" (security invoker: RLS still applies).
create or replace function public.create_meeting_with_tasks(
  p_title text, p_meeting_date date, p_notes text, p_tasks jsonb
) returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid; t jsonb;
begin
  if not public.is_admin() then raise exception 'Only admins can approve tasks' using errcode = '42501'; end if;
  insert into public.meetings (title, meeting_date, original_notes, created_by)
    values (p_title, p_meeting_date, coalesce(p_notes, ''), auth.uid()) returning id into v_id;
  for t in select * from jsonb_array_elements(p_tasks) loop
    insert into public.tasks (meeting_id, title, description, owner_id, owner_name, deadline, priority, source_context)
    values (
      v_id, t->>'title', coalesce(t->>'description', ''), nullif(t->>'owner_id', '')::uuid,
      nullif(t->>'owner_name', ''), nullif(t->>'deadline', '')::date,
      coalesce(t->>'priority', 'medium'), coalesce(t->>'source_context', '')
    );
  end loop;
  return v_id;
end $$;

revoke all on function public.create_meeting_with_tasks(text, date, text, jsonb) from public, anon;
grant execute on function public.create_meeting_with_tasks(text, date, text, jsonb) to authenticated;

-- Backfill: accounts created before the sign-up trigger existed have no profile and would be
-- locked out ("No profile found"). Safe to re-run; only inserts missing profiles.
insert into public.profiles (id, email, full_name, role)
select u.id, u.email,
       coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(u.email, '@', 1)),
       case when exists (select 1 from public.admin_emails a where lower(a.email) = lower(u.email)) then 'admin' else 'employee' end
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;

-- If the admin already signed up before being added to admin_emails:
-- update public.profiles set role = 'admin' where email = 'you@example.com';
