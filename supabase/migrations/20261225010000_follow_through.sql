-- Decisions, questions, comments, history, requests, notifications, search, drafts and links.

-- A fingerprint of what was approved, so that sending it twice is safe and sending something else is noticed.
alter table public.meetings add column saved_hash text;

create table public.meeting_people (
  meeting_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null,
  primary key (meeting_id, user_id),
  foreign key (meeting_id, workspace_id) references public.meetings(id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.memberships(workspace_id, user_id) on delete cascade
);
create index meeting_people_user_idx on public.meeting_people(user_id);

create table public.meeting_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null,
  workspace_id uuid not null,
  kind text not null check (kind in ('decision', 'question')),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  source_context text not null default '' check (char_length(source_context) <= 1000),
  answer text not null default '' check (char_length(answer) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (meeting_id, workspace_id) references public.meetings(id, workspace_id) on delete cascade
);
create index meeting_items_workspace_idx on public.meeting_items(workspace_id);
create index meeting_items_meeting_idx on public.meeting_items(meeting_id);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  workspace_id uuid not null,
  author_id uuid default auth.uid() references public.profiles(id) on delete set null,
  author_name text not null default '',
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (task_id, workspace_id) references public.tasks(id, workspace_id) on delete cascade
);
create index task_comments_task_idx on public.task_comments(task_id, created_at);

-- Written by the database only, so the history cannot be edited.
create table public.task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null,
  workspace_id uuid not null,
  actor_name text not null default '',
  field text not null,
  old_value text,
  new_value text,
  created_at timestamptz not null default now(),
  foreign key (task_id, workspace_id) references public.tasks(id, workspace_id) on delete cascade
);
create index task_events_task_idx on public.task_events(task_id, id);

create table public.task_requests (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  workspace_id uuid not null,
  kind text not null check (kind in ('new_date', 'not_mine')),
  new_deadline date,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  requested_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  approved boolean,
  check ((kind = 'new_date') = (new_deadline is not null)),
  foreign key (task_id, workspace_id) references public.tasks(id, workspace_id) on delete cascade,
  foreign key (workspace_id, requested_by) references public.memberships(workspace_id, user_id) on delete cascade
);
create unique index task_requests_one_open on public.task_requests(task_id) where decided_at is null;
create index task_requests_workspace_idx on public.task_requests(workspace_id) where decided_at is null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  workspace_id uuid not null,
  task_id uuid not null,
  kind text not null check (kind in ('assigned', 'comment', 'request', 'approved', 'declined', 'due_soon', 'overdue')),
  title text not null,
  actor_name text not null default '',
  about_date date,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (task_id, workspace_id) references public.tasks(id, workspace_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.memberships(workspace_id, user_id) on delete cascade
);
create index notifications_user_idx on public.notifications(user_id, workspace_id, created_at desc);
-- One reminder of each kind for each deadline, however often the job runs.
create unique index notifications_once on public.notifications(task_id, user_id, kind, about_date) where kind in ('due_soon', 'overdue');

create table public.drafts (
  workspace_id uuid not null,
  user_id uuid not null default auth.uid(),
  data jsonb not null check (char_length(data::text) <= 400000),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.memberships(workspace_id, user_id) on delete cascade
);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null,
  workspace_id uuid not null,
  token_hash text not null unique,
  include_notes boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (meeting_id, workspace_id) references public.meetings(id, workspace_id) on delete cascade
);
create index share_links_meeting_idx on public.share_links(meeting_id);

create table public.calendar_feeds (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['meeting_people', 'meeting_items', 'task_comments', 'task_events', 'task_requests', 'notifications', 'drafts', 'share_links', 'calendar_feeds'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Which meetings a member can open: they were there, were given a task in it, or it is open to everyone.
create function private.my_meetings() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.id), '{}') from public.meetings m
  where m.workspace_id = any (private.my_workspaces()) and (
    m.notes_access = 'workspace'
    or exists (select 1 from public.tasks t where t.meeting_id = m.id and t.owner_id = auth.uid())
    or exists (select 1 from public.meeting_people p where p.meeting_id = m.id and p.user_id = auth.uid()));
$$;
create function private.can_read_notes(p_meeting uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meetings m where m.id = p_meeting and (
    private.manages(m.workspace_id)
    or (m.notes_access = 'workspace' and private.role_in(m.workspace_id) is not null)
    or (m.notes_access = 'present' and private.role_in(m.workspace_id) is not null
        and exists (select 1 from public.meeting_people p where p.meeting_id = m.id and p.user_id = auth.uid()))));
$$;

/* The only way to read notes. Returns nothing when the caller may not see them. */
create function public.meeting_notes(p_meeting uuid) returns text
language sql stable security definer set search_path = '' as $$
  select original_notes from public.meetings where id = p_meeting and private.can_read_notes(p_meeting);
$$;

drop policy meetings_select on public.meetings;
drop policy meetings_admin_write on public.meetings;
drop function public.is_admin();
create policy meetings_select on public.meetings for select to authenticated using (
  workspace_id = any ((select private.managed_workspaces())::uuid[]) or id = any ((select private.my_meetings())::uuid[]));
create policy meetings_update on public.meetings for update to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));
create policy meetings_delete on public.meetings for delete to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));

grant select, insert, delete on public.meeting_people to authenticated;
grant select, insert (meeting_id, workspace_id, kind, body, source_context), update (body, answer), delete on public.meeting_items to authenticated;
grant select, insert (task_id, workspace_id, body), delete on public.task_comments to authenticated;
grant select on public.task_events to authenticated;
grant select, insert (task_id, workspace_id, kind, new_deadline, reason), delete on public.task_requests to authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant select, insert (workspace_id, data), update (data, updated_at), delete on public.drafts to authenticated;
grant select (id, meeting_id, workspace_id, include_notes, created_at, expires_at), delete on public.share_links to authenticated;
grant select (user_id, created_at), delete on public.calendar_feeds to authenticated;

-- "Can see the meeting" and "can see the task" reuse the rules on those tables.
create policy meeting_people_select on public.meeting_people for select to authenticated using (exists (select 1 from public.meetings m where m.id = meeting_id));
create policy meeting_people_insert on public.meeting_people for insert to authenticated with check (workspace_id = any ((select private.managed_workspaces())::uuid[]));
create policy meeting_people_delete on public.meeting_people for delete to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));

create policy meeting_items_select on public.meeting_items for select to authenticated using (
  workspace_id = any ((select private.managed_workspaces())::uuid[]) or meeting_id = any ((select private.my_meetings())::uuid[]));
create policy meeting_items_insert on public.meeting_items for insert to authenticated with check (workspace_id = any ((select private.managed_workspaces())::uuid[]));
create policy meeting_items_update on public.meeting_items for update to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));
create policy meeting_items_delete on public.meeting_items for delete to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));

create policy task_comments_select on public.task_comments for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id));
create policy task_comments_insert on public.task_comments for insert to authenticated with check (
  author_id = (select auth.uid()) and exists (select 1 from public.tasks t where t.id = task_id and t.workspace_id = task_comments.workspace_id));
create policy task_comments_delete on public.task_comments for delete to authenticated using (
  author_id = (select auth.uid()) or workspace_id = any ((select private.managed_workspaces())::uuid[]));

create policy task_events_select on public.task_events for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id));

create policy task_requests_select on public.task_requests for select to authenticated using (
  requested_by = (select auth.uid()) or workspace_id = any ((select private.managed_workspaces())::uuid[]));
create policy task_requests_insert on public.task_requests for insert to authenticated with check (
  requested_by = (select auth.uid()) and exists (select 1 from public.tasks t where t.id = task_id and t.owner_id = (select auth.uid()) and t.status <> 'completed'));
create policy task_requests_delete on public.task_requests for delete to authenticated using (requested_by = (select auth.uid()) and decided_at is null);

create policy notifications_select on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated using (user_id = (select auth.uid()));

create policy drafts_all on public.drafts for all to authenticated
  using (user_id = (select auth.uid()) and workspace_id = any ((select private.managed_workspaces())::uuid[]))
  with check (user_id = (select auth.uid()) and workspace_id = any ((select private.managed_workspaces())::uuid[]));

create policy share_links_select on public.share_links for select to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));
create policy share_links_delete on public.share_links for delete to authenticated using (workspace_id = any ((select private.managed_workspaces())::uuid[]));

create policy calendar_feeds_select on public.calendar_feeds for select to authenticated using (user_id = (select auth.uid()));
create policy calendar_feeds_delete on public.calendar_feeds for delete to authenticated using (user_id = (select auth.uid()));

-- History and notifications.
create function private.name_of(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select full_name from public.profiles where id = p_user), '');
$$;

create function private.notify(p_user uuid, p_task public.tasks, p_kind text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.notifications (user_id, workspace_id, task_id, kind, title, actor_name)
  select p_user, p_task.workspace_id, p_task.id, p_kind, p_task.title, private.name_of(auth.uid())
  where p_user is not null and p_user is distinct from auth.uid();
$$;

create function private.record_task() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}' end;
  v_after jsonb := to_jsonb(new);
  v_field text;
begin
  if tg_op = 'INSERT' then
    insert into public.task_events (task_id, workspace_id, actor_name, field) values (new.id, new.workspace_id, private.name_of(auth.uid()), 'created');
  else
    foreach v_field in array array['title', 'description', 'deadline', 'priority', 'status'] loop
      if v_before->v_field is distinct from v_after->v_field then
        insert into public.task_events (task_id, workspace_id, actor_name, field, old_value, new_value)
        values (new.id, new.workspace_id, private.name_of(auth.uid()), v_field,
          -- The old and new text of long details is left out to keep the history small.
          case when v_field <> 'description' then v_before->>v_field end,
          case when v_field = 'status' and new.status = 'blocked' then 'blocked: ' || new.blocked_reason when v_field <> 'description' then v_after->>v_field end);
      end if;
    end loop;
    if old.owner_id is distinct from new.owner_id then
      insert into public.task_events (task_id, workspace_id, actor_name, field, old_value, new_value)
      values (new.id, new.workspace_id, private.name_of(auth.uid()), 'owner', nullif(private.name_of(old.owner_id), ''), nullif(private.name_of(new.owner_id), ''));
      -- A request made by the previous owner no longer applies.
      delete from public.task_requests where task_id = new.id and decided_at is null;
    elsif new.status = 'completed' and old.status <> 'completed' then
      -- Nothing is left to ask for once the work is done.
      delete from public.task_requests where task_id = new.id and decided_at is null;
    end if;
  end if;
  if new.owner_id is not null and (tg_op = 'INSERT' or old.owner_id is distinct from new.owner_id) then
    perform private.notify(new.owner_id, new, 'assigned');
  end if;
  return null;
end $$;
create trigger tasks_record after insert or update on public.tasks for each row execute function private.record_task();

create function private.before_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.take('comment:' || auth.uid(), 'minute', 60) then raise exception 'Too many comments, please wait a minute' using errcode = 'P0001'; end if;
  new.author_name := private.name_of(auth.uid());
  return new;
end $$;
create trigger task_comments_before before insert on public.task_comments for each row execute function private.before_comment();

create function private.after_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_task public.tasks; v_user uuid;
begin
  select * into v_task from public.tasks where id = new.task_id;
  for v_user in
    -- The owner, and the admins who wrote the task or already joined in.
    select v_task.owner_id
    union select m.user_id from public.memberships m where m.workspace_id = v_task.workspace_id and m.role <> 'member'
      and (m.user_id = v_task.created_by or exists (select 1 from public.task_comments c where c.task_id = new.task_id and c.author_id = m.user_id))
  loop
    perform private.notify(v_user, v_task, 'comment');
  end loop;
  return null;
end $$;
create trigger task_comments_after after insert on public.task_comments for each row execute function private.after_comment();

create function private.after_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_task public.tasks;
begin
  select * into v_task from public.tasks where id = new.task_id;
  perform private.notify(m.user_id, v_task, 'request') from public.memberships m where m.workspace_id = new.workspace_id and m.role <> 'member';
  return null;
end $$;
create trigger task_requests_after after insert on public.task_requests for each row execute function private.after_request();

create function public.decide_request(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.task_requests; v_task public.tasks;
begin
  select * into v from public.task_requests where id = p_request for update;
  if v.id is null or not private.manages(v.workspace_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v.decided_at is not null then raise exception 'This request is already answered' using errcode = 'P0001'; end if;
  update public.task_requests set decided_at = now(), approved = p_approve where id = v.id;
  if p_approve and v.kind = 'new_date' then update public.tasks set deadline = v.new_deadline where id = v.task_id;
  elsif p_approve then update public.tasks set owner_id = null where id = v.task_id;
  end if;
  select * into v_task from public.tasks where id = v.task_id;
  perform private.notify(v.requested_by, v_task, case when p_approve then 'approved' else 'declined' end);
end $$;

/* Reminds each person once per deadline: from the day before it, and once it has passed.
   Runs every hour and acts from 8 in the morning in the person's own time zone. */
create function private.send_reminders() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_sent integer;
begin
  with due as (
    select t.id, t.workspace_id, t.owner_id, t.title, t.deadline, (now() at time zone p.time_zone) as local_now
    from public.tasks t join public.profiles p on p.id = t.owner_id
    where t.status <> 'completed' and t.deadline is not null and t.deadline <= current_date + 2
  )
  insert into public.notifications (user_id, workspace_id, task_id, kind, title, about_date)
  select owner_id, workspace_id, id, case when deadline < local_now::date then 'overdue' else 'due_soon' end, title, deadline
  from due where extract(hour from local_now) >= 8 and deadline <= local_now::date + 1
  on conflict (task_id, user_id, kind, about_date) where kind in ('due_soon', 'overdue') do nothing;
  get diagnostics v_sent = row_count;
  delete from private.usage where period < now() - interval '2 days';
  delete from public.notifications where created_at < now() - interval '90 days' and (read_at is not null or created_at < now() - interval '180 days');
  delete from public.invitations where expires_at < now() - interval '30 days';
  delete from public.share_links where expires_at < now() - interval '30 days';
  return v_sent;
end $$;

-- The database runs the job itself, so no server secret is needed.
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('send-reminders', '5 * * * *', 'select private.send_reminders()');
  end if;
end $$;

-- Saving what a person approved.
create function private.add_tasks(p_workspace uuid, p_meeting uuid, p_tasks jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare t jsonb; v_existing uuid; v_title text;
begin
  if jsonb_array_length(p_tasks) > 50 then raise exception 'Too many tasks at once' using errcode = 'P0001'; end if;
  select title into v_title from public.meetings where id = p_meeting;
  for t in select * from jsonb_array_elements(p_tasks) loop
    v_existing := nullif(t->>'update_id', '')::uuid;
    if v_existing is not null then
      -- The same work came up again: move the open task forward instead of adding a second one.
      update public.tasks set owner_id = coalesce(nullif(t->>'owner_id', '')::uuid, owner_id), deadline = coalesce(nullif(t->>'deadline', '')::date, deadline)
        where id = v_existing and workspace_id = p_workspace and status <> 'completed';
      if not found then raise exception 'A task you chose to update was finished or deleted meanwhile. It is now listed as a new task, so check it and save again.' using errcode = 'P0001'; end if;
      insert into public.task_comments (task_id, workspace_id, body)
        values (v_existing, p_workspace, left('Raised again in "' || v_title || '": ' || coalesce(nullif(t->>'source_context', ''), t->>'title'), 2000));
    else
      insert into public.tasks (workspace_id, meeting_id, title, description, owner_id, owner_name, helpers, deadline, priority, source_context, created_by)
      values (p_workspace, p_meeting, t->>'title', coalesce(t->>'description', ''), nullif(t->>'owner_id', '')::uuid, nullif(t->>'owner_name', ''),
        coalesce(t->>'helpers', ''), nullif(t->>'deadline', '')::date, coalesce(t->>'priority', 'medium'), coalesce(t->>'source_context', ''), auth.uid());
    end if;
  end loop;
end $$;

create function private.add_items(p_workspace uuid, p_meeting uuid, p_items jsonb) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.meeting_items (meeting_id, workspace_id, kind, body, source_context)
  select p_meeting, p_workspace, i->>'kind', i->>'body', coalesce(i->>'source_context', '') from jsonb_array_elements(p_items) i limit 100;
$$;

/* Saves a meeting with everything approved, in one step. Sending the same id twice saves it once. */
create function public.save_meeting(p_workspace uuid, p_id uuid, p_meeting jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_hash text := md5(p_meeting::text); v_saved text;
begin
  if not private.manages(p_workspace) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select coalesce(saved_hash, '') into v_saved from public.meetings where id = p_id and workspace_id = p_workspace;
  if v_saved = v_hash then return p_id; end if;
  if v_saved is not null then
    raise exception 'This meeting was already saved, so these changes were not added. Open it under Meetings to edit it, or start over here for a new one.' using errcode = 'P0001';
  end if;
  if not private.take('meetings:' || p_workspace, 'day', 200) then raise exception 'This workspace has saved a lot of meetings today. Try again tomorrow.' using errcode = 'P0001'; end if;
  insert into public.meetings (id, workspace_id, title, meeting_date, original_notes, summary, notes_access, extracted_by, created_by, saved_hash)
  values (p_id, p_workspace, p_meeting->>'title', (p_meeting->>'meeting_date')::date, coalesce(p_meeting->>'original_notes', ''),
    coalesce(p_meeting->>'summary', ''), coalesce(p_meeting->>'notes_access', 'admins'), nullif(p_meeting->>'extracted_by', ''), auth.uid(), v_hash);
  insert into public.meeting_people (meeting_id, workspace_id, user_id)
    select distinct p_id, p_workspace, person::uuid from jsonb_array_elements_text(coalesce(p_meeting->'people', '[]')) person;
  perform private.add_tasks(p_workspace, p_id, coalesce(p_meeting->'tasks', '[]'));
  perform private.add_items(p_workspace, p_id, coalesce(p_meeting->'items', '[]'));
  delete from public.drafts where workspace_id = p_workspace and user_id = auth.uid();
  return p_id;
end $$;

/* Adds newly approved tasks, decisions and questions to a saved meeting. */
create function public.add_to_meeting(p_meeting uuid, p_tasks jsonb, p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_workspace uuid;
begin
  select workspace_id into v_workspace from public.meetings where id = p_meeting;
  if v_workspace is null or not private.manages(v_workspace) then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform private.add_tasks(v_workspace, p_meeting, p_tasks);
  perform private.add_items(v_workspace, p_meeting, p_items);
end $$;

create function public.set_meeting_people(p_meeting uuid, p_people uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.meeting_people where meeting_id = p_meeting and user_id <> all (p_people);
  insert into public.meeting_people (meeting_id, workspace_id, user_id)
    select m.id, m.workspace_id, person from public.meetings m, unnest(p_people) person where m.id = p_meeting on conflict do nothing;
end $$;

-- Search. Every branch repeats the rule that decides who may see that row.
create index meetings_search_idx on public.meetings using gin (to_tsvector('simple', title || ' ' || summary || ' ' || original_notes));
create index tasks_search_idx on public.tasks using gin (to_tsvector('simple', title || ' ' || description || ' ' || source_context));
create index meeting_items_search_idx on public.meeting_items using gin (to_tsvector('simple', body || ' ' || source_context || ' ' || answer));

create function public.search(p_workspace uuid, p_query text) returns table (kind text, id uuid, meeting_id uuid, title text, excerpt text, happened_on date)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_query tsquery;
  v_manages boolean := private.manages(p_workspace);
  v_mine uuid[] := private.my_meetings();
  -- ts_headline would add HTML, so matches are marked with characters that cannot occur in text.
  v_marks constant text := 'StartSel=' || chr(2) || ', StopSel=' || chr(3) || ', MaxFragments=1, MaxWords=25, MinWords=8';
begin
  if private.role_in(p_workspace) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' & ')) into v_query
    -- quote_literal writes a backslash in a form that to_tsquery cannot read.
    from regexp_split_to_table(translate(left(p_query, 200), chr(92), ' '), '\s+') w where to_tsvector('simple', w) <> ''::tsvector;
  if v_query is null then return; end if;
  return query (
    select 'task', t.id, t.meeting_id, t.title, ts_headline('simple', concat_ws(' ', t.description, t.source_context), v_query, v_marks), coalesce(t.deadline, t.created_at::date)
    from public.tasks t where t.workspace_id = p_workspace and (v_manages or t.owner_id = auth.uid())
      and to_tsvector('simple', t.title || ' ' || t.description || ' ' || t.source_context) @@ v_query order by t.created_at desc limit 25
  ) union all (
    select i.kind, i.id, i.meeting_id, i.body, ts_headline('simple', concat_ws(' ', i.answer, i.source_context), v_query, v_marks), m.meeting_date
    from public.meeting_items i join public.meetings m on m.id = i.meeting_id where i.workspace_id = p_workspace and (v_manages or i.meeting_id = any (v_mine))
      and to_tsvector('simple', i.body || ' ' || i.source_context || ' ' || i.answer) @@ v_query order by m.meeting_date desc limit 25
  ) union all (
    -- Words found only in notes the caller may not read must not show up, not even as a match.
    select 'meeting', m.id, m.id, m.title, ts_headline('simple', concat_ws(' ', m.summary, case when private.can_read_notes(m.id) then m.original_notes end), v_query, v_marks), m.meeting_date
    from public.meetings m where m.workspace_id = p_workspace and (v_manages or m.id = any (v_mine))
      and to_tsvector('simple', m.title || ' ' || m.summary || ' ' || m.original_notes) @@ v_query
      and (private.can_read_notes(m.id) or to_tsvector('simple', m.title || ' ' || m.summary) @@ v_query) order by m.meeting_date desc limit 25
  );
end $$;

-- Links that work without an account. The token is long and random, stored only as a hash, and can end.
create function public.create_share_link(p_meeting uuid, p_include_notes boolean, p_days integer) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := private.new_token(); v_workspace uuid;
begin
  select workspace_id into v_workspace from public.meetings where id = p_meeting;
  if v_workspace is null or not private.manages(v_workspace) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_days not between 1 and 90 then raise exception 'Choose between 1 and 90 days' using errcode = 'P0001'; end if;
  insert into public.share_links (meeting_id, workspace_id, token_hash, include_notes, expires_at)
    values (p_meeting, v_workspace, private.hash_token(v_token), p_include_notes, now() + make_interval(days => p_days));
  return v_token;
end $$;

create function public.read_shared_recap(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', m.title, 'meeting_date', m.meeting_date, 'summary', m.summary, 'expires_at', s.expires_at,
    'notes', case when s.include_notes then m.original_notes end,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'body', i.body, 'answer', i.answer) order by i.created_at, i.id), '[]') from public.meeting_items i where i.meeting_id = m.id),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'owner', coalesce(p.full_name, t.owner_name), 'deadline', t.deadline, 'status', t.status) order by t.deadline nulls last, t.title), '[]')
      from public.tasks t left join public.profiles p on p.id = t.owner_id where t.meeting_id = m.id))
  from public.share_links s join public.meetings m on m.id = s.meeting_id
  where s.token_hash = private.hash_token(p_token) and s.expires_at > now();
$$;

create function public.create_calendar_feed() returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := private.new_token();
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.calendar_feeds (user_id, token_hash) values (auth.uid(), private.hash_token(v_token))
    on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now();
  return v_token;
end $$;

create function public.read_calendar(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'description', t.description, 'deadline', t.deadline, 'meeting', m.title) order by t.deadline), '[]')
    from public.tasks t left join public.meetings m on m.id = t.meeting_id
    where t.owner_id = f.user_id and t.status <> 'completed' and t.deadline is not null)
  from public.calendar_feeds f where f.token_hash = private.hash_token(p_token);
$$;

create function public.ping() returns boolean language sql stable set search_path = '' as $$ select true $$;

-- Functions are closed first, then opened one by one.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_workspaces(), private.managed_workspaces(), private.my_meetings(), private.manages(uuid) to authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.use_ai(uuid, text, text), public.list_people(uuid), public.create_workspace(text), public.delete_workspace(uuid, text), public.set_role(uuid, uuid, text),
  public.remove_member(uuid, uuid, uuid), public.create_invitation(uuid, text, text, integer), public.accept_invitation(text), public.delete_account(),
  public.meeting_notes(uuid), public.save_meeting(uuid, uuid, jsonb), public.add_to_meeting(uuid, jsonb, jsonb), public.set_meeting_people(uuid, uuid[]),
  public.search(uuid, text), public.decide_request(uuid, boolean), public.create_share_link(uuid, boolean, integer), public.create_calendar_feed()
  to authenticated;
grant execute on function public.preview_invitation(text), public.read_shared_recap(text), public.read_calendar(text), public.ping() to anon, authenticated;
