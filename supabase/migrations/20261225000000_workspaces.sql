-- Workspaces: every team has its own space, with owners, admins and members.
-- All existing rows move into one first workspace. Nothing is deleted.

-- Helpers live in a schema the API does not expose.
create schema if not exists private;
grant usage on schema private to authenticated, anon;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  day_first boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.memberships (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  other_names text[] not null default '{}' check (cardinality(other_names) <= 10 and char_length(array_to_string(other_names, '')) <= 500),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index memberships_user_idx on public.memberships(user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  -- With an address, only that verified address can use the link, once.
  email text check (char_length(email) <= 320),
  token_hash text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz
);
create index invitations_workspace_idx on public.invitations(workspace_id);

alter table public.workspaces enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;

alter table public.profiles add column time_zone text not null default 'Asia/Kolkata' check (char_length(time_zone) <= 64);

alter table public.meetings
  add column workspace_id uuid references public.workspaces(id) on delete cascade,
  add column summary text not null default '' check (char_length(summary) <= 2000),
  add column notes_access text not null default 'admins' check (notes_access in ('admins', 'present', 'workspace')),
  add column archived_at timestamptz,
  add column extracted_by text check (char_length(extracted_by) <= 120);

alter table public.tasks
  alter column meeting_id drop not null,
  add column workspace_id uuid references public.workspaces(id) on delete cascade,
  add column created_by uuid references public.profiles(id) on delete set null,
  add column blocked_reason text not null default '' check (char_length(blocked_reason) <= 500),
  add column helpers text not null default '' check (char_length(helpers) <= 300),
  add column checklist jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array' and char_length(checklist::text) <= 8000),
  add column date_changes integer not null default 0,
  add column accepted_at timestamptz,
  add column completed_at timestamptz;

-- Move existing data. Triggers are off so that "last changed" times survive.
alter table public.tasks disable trigger user;
do $$
declare v_workspace uuid;
begin
  if not exists (select 1 from public.profiles) and not exists (select 1 from public.meetings) then return; end if;
  insert into public.workspaces (name) values ('Our workspace') returning id into v_workspace;
  insert into public.memberships (workspace_id, user_id, role, joined_at)
    select v_workspace, id, case role when 'admin' then 'admin' else 'member' end, created_at from public.profiles;
  -- The owner is the address in app.first_owner when set, otherwise the oldest admin account.
  update public.memberships set role = 'owner' where user_id = (
    select id from public.profiles
    order by lower(email) = lower(coalesce(current_setting('app.first_owner', true), '')) desc, role = 'admin' desc, created_at, id limit 1);
  update public.meetings set workspace_id = v_workspace;
  update public.tasks set workspace_id = v_workspace;
end $$;
alter table public.tasks enable trigger user;

alter table public.meetings alter column workspace_id set not null, add unique (id, workspace_id);
alter table public.tasks alter column workspace_id set not null, add unique (id, workspace_id),
  -- A task cannot point at a meeting or a person from another workspace.
  add constraint tasks_meeting_workspace_fkey foreign key (meeting_id, workspace_id) references public.meetings(id, workspace_id) on delete cascade,
  add constraint tasks_owner_member_fkey foreign key (workspace_id, owner_id) references public.memberships(workspace_id, user_id) on delete set null (owner_id),
  drop constraint tasks_status_check,
  add constraint tasks_status_check check (status in ('pending', 'in_progress', 'blocked', 'completed')),
  add constraint tasks_blocked_needs_reason check (status <> 'blocked' or btrim(blocked_reason) <> '');
create index meetings_workspace_idx on public.meetings(workspace_id, meeting_date desc);
create index tasks_workspace_idx on public.tasks(workspace_id, created_at desc);

-- Who is asking. Policies wrap these in a sub-select, so each runs once per query, not once per row.
create function private.my_workspaces() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(workspace_id), '{}') from public.memberships where user_id = auth.uid();
$$;
create function private.managed_workspaces() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(workspace_id), '{}') from public.memberships where user_id = auth.uid() and role in ('owner', 'admin');
$$;
create function private.role_in(p_workspace uuid) returns text
language sql stable security definer set search_path = '' as $$
  select role from public.memberships where workspace_id = p_workspace and user_id = auth.uid();
$$;
create function private.manages(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_in(p_workspace) in ('owner', 'admin'), false);
$$;

create function private.new_token() returns text language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;
create function private.hash_token(p_token text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- Usage counters for limits that hold across every server.
create table private.usage (key text not null, period timestamptz not null, used integer not null default 1, primary key (key, period));

/* Counts one use and says whether it is still within the limit. */
create function private.take(p_key text, p_unit text, p_max integer) returns boolean
language sql volatile security definer set search_path = '' as $$
  insert into private.usage as u (key, period) values (p_key, date_trunc(p_unit, now()))
  on conflict (key, period) do update set used = u.used + 1
  returning used <= p_max;
$$;

/* Checks the limits before an AI request. Returns 'ok' or the name of the limit that was reached. */
create function public.use_ai(p_workspace uuid, p_kind text, p_ip_hash text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_audio boolean := p_kind = 'audio';
begin
  if not private.manages(p_workspace) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_kind not in ('text', 'audio') then raise exception 'Unknown kind' using errcode = '22023'; end if;
  if not private.take('ai:minute:' || auth.uid(), 'minute', 20) or not private.take('ai:ip:' || left(p_ip_hash, 64), 'minute', 60) then return 'minute'; end if;
  if not private.take(p_kind || ':user:' || auth.uid(), 'day', case when v_audio then 30 else 40 end) then return 'user'; end if;
  if not private.take(p_kind || ':workspace:' || p_workspace, 'day', case when v_audio then 45 else 100 end) then return 'workspace'; end if;
  if not private.take(p_kind || ':app', 'day', case when v_audio then 90 else 400 end) then return 'app'; end if;
  return 'ok';
end $$;

-- Tasks: values the database works out itself.
create function private.prepare_task() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status <> 'blocked' then new.blocked_reason := ''; end if;
  if new.owner_id is not null then new.owner_name := null; end if;
  if tg_op = 'INSERT' then
    new.completed_at := case when new.status = 'completed' then now() end;
    return new;
  end if;
  new.updated_at := now();
  if new.status = 'completed' and old.status <> 'completed' then new.completed_at := now();
  elsif new.status <> 'completed' then new.completed_at := null;
  end if;
  if old.deadline is not null and new.deadline is distinct from old.deadline then new.date_changes := old.date_changes + 1; end if;
  if new.owner_id is distinct from old.owner_id then new.accepted_at := null;
  elsif new.accepted_at is distinct from old.accepted_at and new.accepted_at is not null then new.accepted_at := now();
  end if;
  return new;
end $$;
drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_prepare before insert or update on public.tasks for each row execute function private.prepare_task();

-- Members change only how their own work is going. This runs as the caller, so trusted functions pass.
create or replace function public.guard_task_update() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not private.manages(old.workspace_id)
    and (new.title, new.description, new.owner_id, new.owner_name, new.helpers, new.deadline, new.priority)
      is distinct from (old.title, old.description, old.owner_id, old.owner_name, old.helpers, old.deadline, old.priority)
    -- People may still edit a task they wrote for themselves, but not give it to someone else.
    and (old.created_by is distinct from auth.uid() or old.meeting_id is not null or new.owner_id is distinct from auth.uid()) then
    raise exception 'Members can only update how their own task is going' using errcode = '42501';
  end if;
  return new;
end $$;

-- Someone who leaves keeps their name on finished work and gives up open work.
create function private.before_member_leaves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.workspaces where id = old.workspace_id) then return old; end if;
  if old.role = 'owner' then
    perform pg_advisory_xact_lock(hashtext('owner:' || old.workspace_id));
    if not exists (select 1 from public.memberships where workspace_id = old.workspace_id and role = 'owner' and user_id <> old.user_id) then
      raise exception 'A workspace needs at least one owner' using errcode = 'P0001';
    end if;
  end if;
  update public.tasks set owner_id = null, owner_name = coalesce((select left(full_name, 120) from public.profiles where id = old.user_id), 'Former member')
    where workspace_id = old.workspace_id and owner_id = old.user_id;
  return old;
end $$;
create trigger memberships_leave before delete on public.memberships for each row execute function private.before_member_leaves();

create function private.keep_one_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Two owners stepping down at the same moment must not both succeed.
  perform pg_advisory_xact_lock(hashtext('owner:' || old.workspace_id));
  if not exists (select 1 from public.memberships where workspace_id = old.workspace_id and role = 'owner' and user_id <> old.user_id) then
    raise exception 'A workspace needs at least one owner' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger memberships_keep_owner before update of role on public.memberships
  for each row when (old.role = 'owner' and new.role <> 'owner') execute function private.keep_one_owner();

-- Accounts no longer carry a role of their own. profiles.role stays as a record of the old roles.
drop trigger if exists profiles_keep_one_admin on public.profiles;
drop trigger if exists on_auth_user_confirmed on auth.users;
drop trigger if exists profiles_guard on public.profiles;
drop function if exists public.keep_one_admin();
drop function if exists public.handle_email_confirmed();
drop function if exists public.guard_profile_update();
drop function if exists public.is_listed_admin(text);
drop function if exists public.create_meeting_with_tasks(text, date, text, jsonb);
drop function if exists public.touch_updated_at();
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, left(coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)), 120));
  return new;
end $$;

create function private.check_profile() returns trigger language plpgsql set search_path = '' as $$
begin
  if char_length(btrim(new.full_name)) not between 1 and 120 then raise exception 'A name needs 1 to 120 characters' using errcode = '22023'; end if;
  -- An unknown zone would stop the reminder job for everyone.
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.time_zone) then raise exception 'Unknown time zone' using errcode = '22023'; end if;
  return new;
end $$;
create trigger profiles_check before update of full_name, time_zone on public.profiles for each row execute function private.check_profile();

-- What each signed-in person may do. Columns that are not listed cannot be read or written at all,
-- which is how meeting notes stay closed: they are read only through meeting_notes().
revoke all on public.admin_emails, public.workspaces, public.memberships, public.invitations, public.profiles, public.meetings, public.tasks from anon, authenticated;
grant select on public.workspaces, public.memberships, public.profiles, public.tasks to authenticated;
grant update (name, day_first) on public.workspaces to authenticated;
grant update (other_names) on public.memberships to authenticated;
grant select (id, workspace_id, role, email, created_by, created_at, expires_at, accepted_at), delete on public.invitations to authenticated;
grant update (full_name, time_zone) on public.profiles to authenticated;
grant select (id, workspace_id, title, meeting_date, summary, notes_access, archived_at, extracted_by, created_by, created_at),
  update (title, meeting_date, summary, notes_access, archived_at), delete on public.meetings to authenticated;
grant insert (workspace_id, meeting_id, title, description, owner_id, owner_name, helpers, deadline, priority, source_context, checklist, created_by),
  update (title, description, owner_id, owner_name, helpers, deadline, priority, status, blocked_reason, checklist, accepted_at), delete on public.tasks to authenticated;

drop policy profiles_select on public.profiles;
drop policy profiles_admin_update on public.profiles;
create policy profiles_own_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_own_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy workspaces_select on public.workspaces for select to authenticated using (id = any ((select private.my_workspaces())::uuid[]));
create policy workspaces_update on public.workspaces for update to authenticated using (id = any ((select private.managed_workspaces())::uuid[]));

create policy memberships_select on public.memberships for select to authenticated using (workspace_id = any ((select private.my_workspaces())::uuid[]));
create policy memberships_update on public.memberships for update to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));

create policy invitations_select on public.invitations for select to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));
create policy invitations_delete on public.invitations for delete to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));

drop policy tasks_select on public.tasks;
drop policy tasks_admin_insert on public.tasks;
drop policy tasks_update on public.tasks;
drop policy tasks_admin_delete on public.tasks;
-- Who wrote a task does not matter here: a former admin wrote many that are no longer theirs to read.
create policy tasks_select on public.tasks for select to authenticated using (
  workspace_id = any ((select private.managed_workspaces())::uuid[])
  or (workspace_id = any ((select private.my_workspaces())::uuid[]) and owner_id = (select auth.uid())));
create policy tasks_insert on public.tasks for insert to authenticated with check (
  created_by = (select auth.uid()) and (
    workspace_id = any ((select private.managed_workspaces())::uuid[])
    or (workspace_id = any ((select private.my_workspaces())::uuid[]) and owner_id = (select auth.uid()) and meeting_id is null)));
create policy tasks_update on public.tasks for update to authenticated using (
  workspace_id = any ((select private.managed_workspaces())::uuid[])
  or (workspace_id = any ((select private.my_workspaces())::uuid[]) and owner_id = (select auth.uid())));
create policy tasks_delete on public.tasks for delete to authenticated using (
  workspace_id = any ((select private.managed_workspaces())::uuid[])
  or (workspace_id = any ((select private.my_workspaces())::uuid[]) and meeting_id is null and owner_id = (select auth.uid()) and created_by = (select auth.uid())));

-- People and workspaces.
create function public.list_people(p_workspace uuid) returns table (id uuid, full_name text, email text, role text, other_names text[])
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, case when private.manages(p_workspace) or p.id = auth.uid() then p.email end, m.role, m.other_names
  from public.memberships m join public.profiles p on p.id = m.user_id
  where m.workspace_id = p_workspace and private.role_in(p_workspace) is not null
  order by lower(p.full_name), p.id;
$$;

create function public.create_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if (select count(*) from public.memberships where user_id = auth.uid() and role = 'owner') >= 10 then
    raise exception 'One person can own up to 10 workspaces' using errcode = 'P0001';
  end if;
  insert into public.workspaces (name) values (btrim(p_name)) returning id into v_id;
  insert into public.memberships (workspace_id, user_id, role) values (v_id, auth.uid(), 'owner');
  return v_id;
end $$;

create function public.delete_workspace(p_workspace uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.role_in(p_workspace) is distinct from 'owner' then raise exception 'Only an owner can delete a workspace' using errcode = '42501'; end if;
  delete from public.workspaces where id = p_workspace and name = btrim(p_name);
  if not found then raise exception 'The name does not match' using errcode = 'P0001'; end if;
end $$;

/* Ends invitations that someone who loses access could still use: those they made, and those sent to them. */
create function private.end_invitations(p_workspace uuid, p_user uuid) returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.invitations where workspace_id = p_workspace and accepted_at is null
    and (created_by = p_user or email = (select lower(p.email) from public.profiles p where p.id = p_user));
$$;

create function public.set_role(p_workspace uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_mine text := private.role_in(p_workspace); v_theirs text;
begin
  if v_mine is null or v_mine = 'member' then raise exception 'Not allowed' using errcode = '42501'; end if;
  select role into v_theirs from public.memberships where workspace_id = p_workspace and user_id = p_user;
  if v_theirs is null then raise exception 'This person is not in the workspace' using errcode = 'P0001'; end if;
  if v_mine <> 'owner' and 'owner' in (v_theirs, p_role) then raise exception 'Only an owner can do this' using errcode = '42501'; end if;
  update public.memberships set role = p_role where workspace_id = p_workspace and user_id = p_user;
  if p_role = 'member' then perform private.end_invitations(p_workspace, p_user); end if;
end $$;

/* Removes a person, or lets someone leave. Their open tasks go to p_hand_to, or become unassigned. */
create function public.remove_member(p_workspace uuid, p_user uuid, p_hand_to uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_mine text := private.role_in(p_workspace); v_theirs text;
begin
  select role into v_theirs from public.memberships where workspace_id = p_workspace and user_id = p_user;
  if v_mine is null or (p_user <> auth.uid() and (v_mine = 'member' or (v_theirs = 'owner' and v_mine <> 'owner'))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_theirs is null then raise exception 'This person is not in the workspace' using errcode = 'P0001'; end if;
  if p_hand_to = p_user then raise exception 'Choose someone else for the open tasks' using errcode = 'P0001'; end if;
  if p_hand_to is not null and v_mine <> 'member' then
    update public.tasks set owner_id = p_hand_to where workspace_id = p_workspace and owner_id = p_user and status <> 'completed';
  end if;
  delete from public.memberships where workspace_id = p_workspace and user_id = p_user;
  perform private.end_invitations(p_workspace, p_user);
  -- Someone who was removed may still have a link that works for anyone.
  if p_user <> auth.uid() then delete from public.invitations where workspace_id = p_workspace and email is null; end if;
end $$;

/* Returns the secret part of the link. Only its hash is stored, so it cannot be shown again. */
create function public.create_invitation(p_workspace uuid, p_role text, p_email text, p_days integer) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := private.new_token(); v_email text := nullif(lower(btrim(p_email)), '');
begin
  if not private.manages(p_workspace) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_role <> 'member' and v_email is null then raise exception 'An admin invitation needs an email address' using errcode = 'P0001'; end if;
  if p_days not between 1 and 30 then raise exception 'Choose between 1 and 30 days' using errcode = 'P0001'; end if;
  if not private.take('invite:' || p_workspace, 'day', 100) then raise exception 'Too many invitations today' using errcode = 'P0001'; end if;
  insert into public.invitations (workspace_id, role, email, token_hash, created_by, expires_at)
    values (p_workspace, p_role, v_email, private.hash_token(v_token), auth.uid(), now() + make_interval(days => p_days));
  return v_token;
end $$;

create function private.open_invitation(p_token text) returns public.invitations
language sql stable security definer set search_path = '' as $$
  select i from public.invitations i where token_hash = private.hash_token(p_token) and expires_at > now() and accepted_at is null;
$$;

create function public.preview_invitation(p_token text) returns table (workspace text, role text, for_address boolean)
language sql stable security definer set search_path = '' as $$
  select w.name, i.role, i.email is not null from private.open_invitation(p_token) i join public.workspaces w on w.id = i.workspace_id;
$$;

create function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.invitations;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select * into v from public.invitations where token_hash = private.hash_token(p_token) for update;
  if v.id is null or v.expires_at <= now() or v.accepted_at is not null then
    raise exception 'This invitation has ended. Ask for a new link.' using errcode = 'P0001';
  end if;
  if v.email is not null then
    if not exists (select 1 from auth.users where id = auth.uid() and lower(email) = v.email and email_confirmed_at is not null) then
      raise exception 'This invitation is for another email address' using errcode = 'P0001';
    end if;
    update public.invitations set accepted_at = now() where id = v.id;
  end if;
  insert into public.memberships (workspace_id, user_id, role) values (v.workspace_id, auth.uid(), v.role)
    -- A member who was invited as an admin becomes one. Nobody loses a role this way.
    on conflict (workspace_id, user_id) do update set role = excluded.role where memberships.role = 'member';
  return v.workspace_id;
end $$;

/* Deletes the caller's account. Workspaces nobody else uses go with it. */
create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  delete from public.workspaces w where exists (select 1 from public.memberships where workspace_id = w.id and user_id = auth.uid())
    and not exists (select 1 from public.memberships where workspace_id = w.id and user_id <> auth.uid());
  delete from public.memberships where user_id = auth.uid();
  delete from public.invitations where created_by = auth.uid() and accepted_at is null;
  delete from auth.users where id = auth.uid();
end $$;
