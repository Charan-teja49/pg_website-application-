-- Recovery looks up provider-confirmed Auth channels only. Profile mobile is contact data.
create table hostel_private.recovery_limits (
 account_id uuid primary key references auth.users(id) on delete cascade,
 window_start timestamptz not null, sent_at timestamptz not null,
 sends integer not null, attempts integer not null
);
create function public.recovery_gate(p_portal text,p_contact text,p_action text) returns uuid
language plpgsql security definer set search_path='' as $$
declare target uuid; allowed uuid;
begin
 if p_portal='admin' then
  select u.id into target from auth.users u join public.admins a on a.auth_user_id=u.id
   where a.is_active and u.email_confirmed_at is not null and lower(u.email)=p_contact and p_contact not like '%@pg.local';
 elsif p_portal='student' then
  select u.id into target from auth.users u join public.students s on s.auth_user_id=u.id
   where s.status='active' and u.phone_confirmed_at is not null and ltrim(u.phone,'+')=ltrim(p_contact,'+');
 end if;
 if target is null then return null; end if;
 if p_action='request' then
  insert into hostel_private.recovery_limits as r values(target,now(),now(),1,0)
  on conflict(account_id) do update set
   window_start=case when r.window_start<=now()-interval '15 minutes' then now() else r.window_start end,
   sends=case when r.window_start<=now()-interval '15 minutes' then 1 else r.sends+1 end,
   sent_at=now(),attempts=0
  where r.sent_at<=now()-interval '60 seconds' and (r.window_start<=now()-interval '15 minutes' or r.sends<3)
  returning account_id into allowed;
 elsif p_action='verify' then
  update hostel_private.recovery_limits set attempts=attempts+1 where account_id=target
   and attempts<5 and sent_at>now()-interval '10 minutes' returning account_id into allowed;
 end if;
 return allowed;
end $$;
revoke all on function public.recovery_gate(text,text,text) from public,anon,authenticated;
grant execute on function public.recovery_gate(text,text,text) to service_role;
