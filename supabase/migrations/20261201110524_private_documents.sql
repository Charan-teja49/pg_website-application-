drop policy units_read_anon on units;
drop view public_room_availability;
create view public_room_availability with (security_barrier=true) as
 select u.id,u.building_id,u.type,u.label,u.capacity,u.occupied_count,u.vacancy_status
 from units u where exists(select from beds b where b.unit_id=u.id);
create view public_building_prices with (security_barrier=true) as
 select id,name,yearly_fee,electricity_fee from buildings;
revoke all on public_room_availability,public_building_prices from public,anon,authenticated;
grant select on public_room_availability,public_building_prices to anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('aadhaar','aadhaar',false,5242880,array['image/png','image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy aadhaar_select_admin on storage.objects;
drop policy aadhaar_insert_admin on storage.objects;
drop policy aadhaar_update_admin on storage.objects;
drop policy aadhaar_delete_admin on storage.objects;
create policy private_identity_documents on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id <> 'aadhaar') with check(bucket_id <> 'aadhaar');

-- This queue survives Storage outages. Only the operator/worker can inspect keys.
create table hostel_private.document_removals(path text primary key, queued_at timestamptz not null default now());
create function public.set_resident_document(p_actor uuid,p_student bigint,p_previous text,p_path text)
returns void language plpgsql security definer set search_path='' as $$
declare s public.students;
begin
 select * into strict s from public.students where id=p_student for update;
 if not public.app_can_admin_building(p_actor,s.building_id) then raise exception 'Document access denied'; end if;
 if s.aadhaar_image_url is distinct from p_previous then raise exception 'Document changed. Refresh the profile.'; end if;
 if p_path is not null and p_path !~ ('^'||s.id||'/[0-9a-f-]{36}$') then raise exception 'Invalid document key'; end if;
 update public.students set aadhaar_image_url=p_path where id=s.id;
 if p_previous ~ ('^'||s.id||'/[0-9a-f-]{36}$') then
   insert into hostel_private.document_removals(path) values(p_previous) on conflict do nothing;
 end if;
end $$;
revoke all on function public.set_resident_document(uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.set_resident_document(uuid,bigint,text,text) to service_role;
