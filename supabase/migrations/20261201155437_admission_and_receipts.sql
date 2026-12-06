revoke create on schema public from public,anon,authenticated;
-- A parent must be in the same building. Historical inconsistencies require
-- operator review before validation, while new rows are checked immediately.
alter table units add unique(id,building_id);
alter table units add constraint unit_parent_section foreign key(parent_unit_id,building_id)
 references units(id,building_id) not valid;
revoke insert on units from authenticated;
grant insert(building_id,parent_unit_id,type,label,capacity) on units to authenticated;

create function public.admit_resident(p_profile jsonb,p_bed bigint) returns students
language plpgsql security invoker set search_path=public,pg_temp as $$
declare s students; b buildings;
begin
 select * into strict b from buildings where id=(p_profile->>'building_id')::bigint;
 insert into students(name,mobile,building_id,course,college_id,parent_mobile,branch,aadhaar_number,notes,status)
 values(p_profile->>'name',p_profile->>'mobile',b.id,p_profile->>'course',p_profile->>'college_id',p_profile->>'parent_mobile',
  p_profile->>'branch',p_profile->>'aadhaar_number',p_profile->>'notes',(p_profile->>'status')::student_status)
 returning * into s;
 insert into fee_structures(student_id,yearly_fee,electricity_fee,non_refundable_fee,total_payable,balance_amount)
 values(s.id,b.yearly_fee,b.electricity_fee,b.non_refundable_fee,0,0);
 if p_bed is not null then perform place_resident(s.id,p_bed,null,b.id,s.status); end if;
 select * into strict s from students where id=s.id;
 return s;
end $$;
revoke all on function admit_resident(jsonb,bigint) from public,anon;
grant execute on function admit_resident(jsonb,bigint) to authenticated;

alter table payments add column receipt_payable numeric(10,2),add column receipt_paid numeric(10,2);
create function hostel_private.snapshot_receipt() returns trigger language plpgsql set search_path='' as $$
begin
 if new.submission_ref is not null then
   select total_payable,total_paid+new.amount into strict new.receipt_payable,new.receipt_paid
     from public.fee_structures where student_id=new.student_id;
 end if;
 return new;
end $$;
create trigger snapshot_receipt before insert on payments for each row execute function hostel_private.snapshot_receipt();

-- Exposed historical lookup functions only describe the calling account.
-- The document service is the sole application caller acting on another UUID.
create function hostel_private.subject_allowed(subject uuid) returns boolean
language sql stable set search_path='' as $$
 select subject=auth.uid() or current_setting('role',true)='service_role'
$$;
revoke all on function hostel_private.subject_allowed(uuid) from public;
grant execute on function hostel_private.subject_allowed(uuid) to authenticated,service_role;
create or replace function public.app_is_active_admin(p_user_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select hostel_private.subject_allowed(p_user_id) and exists(select from public.admins where auth_user_id=p_user_id and is_active)
$$;
create or replace function public.app_is_super_admin(p_user_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select hostel_private.subject_allowed(p_user_id) and exists(select from public.admins where auth_user_id=p_user_id and is_active and role='super')
$$;
create or replace function public.app_can_admin_building(p_user_id uuid,p_building_id bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select hostel_private.subject_allowed(p_user_id) and exists(select from public.admins where auth_user_id=p_user_id
 and is_active and (role='super' or assigned_building_id=p_building_id))
$$;
create or replace function public.app_is_student_owner(p_user_id uuid,p_student_id bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select hostel_private.subject_allowed(p_user_id) and exists(select from public.students where id=p_student_id and auth_user_id=p_user_id and status='active')
$$;
create or replace function public.check_is_admin(p_user_id uuid) returns boolean language sql stable set search_path='' as $$
 select public.app_is_active_admin(p_user_id)
$$;
create or replace function public.check_is_super_admin(p_user_id uuid) returns boolean language sql stable set search_path='' as $$
 select public.app_is_super_admin(p_user_id)
$$;
create or replace function public.check_admin_building_access(p_user_id uuid,p_building_id bigint) returns boolean language sql stable set search_path='' as $$
 select public.app_can_admin_building(p_user_id,p_building_id)
$$;

alter policy students_read_owner_or_admin on public.students using (
 (auth_user_id=auth.uid() and status='active') or public.app_can_admin_building(auth.uid(),building_id));
