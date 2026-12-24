-- Admin rights go only to verified email addresses, and a project always keeps one admin.

create or replace function public.is_listed_admin(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_emails a where lower(a.email) = lower(p_email));
$$;
revoke all on function public.is_listed_admin(text) from public, anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    case when new.email_confirmed_at is not null and public.is_listed_admin(new.email) then 'admin' else 'employee' end
  );
  return new;
end $$;

-- Listed admins who sign up with an unverified address are promoted once they verify it.
create or replace function public.handle_email_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_listed_admin(new.email) then
    update public.profiles set role = 'admin' where id = new.id and role <> 'admin';
  end if;
  return new;
end $$;
revoke all on function public.handle_email_confirmed() from public, anon, authenticated;
drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.handle_email_confirmed();

create or replace function public.keep_one_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and new.role <> 'admin' then
    -- Two admins demoting each other at the same moment must not both succeed.
    perform pg_advisory_xact_lock(hashtext('keep_one_admin'));
    if not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
      raise exception 'At least one admin is required' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.keep_one_admin() from public, anon, authenticated;
drop trigger if exists profiles_keep_one_admin on public.profiles;
create trigger profiles_keep_one_admin before update of role on public.profiles
  for each row execute function public.keep_one_admin();
