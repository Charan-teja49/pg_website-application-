-- Run as the installation operator. The empty table freezes destructive staff writes.
create table public.installation_owner (
  singleton boolean primary key default true check (singleton),
  auth_user_id uuid not null references auth.users(id) on delete restrict
    references public.admins(auth_user_id) on delete restrict
);
alter table public.installation_owner enable row level security;
revoke all on public.installation_owner from public, anon, authenticated, service_role;
grant select on public.installation_owner to authenticated, service_role;
create policy owner_visible_to_super on public.installation_owner for select
  to authenticated using (public.app_is_super_admin(auth.uid()));

create function public.check_owner_assignment() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.admins where auth_user_id = new.auth_user_id
    and role = 'super' and is_active for update;
  if not found then
    raise exception 'Owner requires a verified, linked active superadmin';
  end if;
  return new;
end;
$$;
create trigger validate_owner before insert on public.installation_owner
for each row execute function public.check_owner_assignment();

create function public.guard_owner_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid;
begin
  select auth_user_id into owner_id from public.installation_owner;
  if owner_id is null then
    raise exception using errcode = '42501', message = 'Staff changes require operator assignment of the primary owner';
  end if;
  if old.auth_user_id = owner_id then
    raise exception using errcode = '42501', message = 'Staff management cannot modify the primary owner';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger protect_primary_owner before update or delete on public.admins
for each row execute function public.guard_owner_admin();
revoke execute on function public.check_owner_assignment(), public.guard_owner_admin()
  from public, anon, authenticated, service_role;
revoke truncate, trigger, references on public.admins from public, anon, authenticated, service_role;

-- Only a trusted operator can bootstrap new staff before owner assignment.
create policy staff_insert_requires_owner on public.admins as restrictive
  for insert to authenticated
  with check (exists (select 1 from public.installation_owner));
