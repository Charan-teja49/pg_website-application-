-- Effective privileges are explicit, including hosted projects that grant ALL by default.
do $$
declare t text;
begin
  foreach t in array array['students','buildings','units','beds','fee_structures','payments',
    'complaints','room_change_requests','visitors','announcements','food_menu','maintenance',
    'pg_config','smart_allocation_recommendations','student_allocation_history','algorithm_configurations'] loop
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role',t);
  end loop;
end $$;
grant usage,select on all sequences in schema public to authenticated, service_role;
revoke update on all sequences in schema public from public,anon,authenticated;

create schema if not exists hostel_private;
revoke all on schema hostel_private from public, anon, authenticated;
grant usage on schema hostel_private to authenticated;

create function hostel_private.shared_building(b bigint) returns boolean
language sql stable security definer set search_path='' as $$
 select public.app_can_admin_building(auth.uid(),b)
 or (b is null and public.app_is_active_admin(auth.uid()))
 or exists(select from public.students where auth_user_id=auth.uid() and status='active'
   and (b is null or building_id=b))
$$;
revoke all on function hostel_private.shared_building(bigint) from public;
grant execute on function hostel_private.shared_building(bigint) to authenticated;

drop policy buildings_read_public on buildings;
create policy buildings_read_member on buildings for select to authenticated using(hostel_private.shared_building(id));
drop policy announcements_read_public on announcements;
create policy announcements_read_member on announcements for select to authenticated using(hostel_private.shared_building(building_id));
drop policy food_menu_read_public on food_menu;
create policy menu_read_member on food_menu for select to authenticated using(hostel_private.shared_building(building_id));
drop policy pg_config_read_anon on public.pg_config;
alter policy pg_config_read_authenticated on public.pg_config using(hostel_private.shared_building(null));
alter view vw_enriched_room_state set (security_invoker=true);
revoke all on vw_enriched_room_state from public,anon,authenticated;
grant select on vw_enriched_room_state to authenticated;
alter policy units_read_admin_or_student on units using(hostel_private.shared_building(building_id));
create or replace function public.app_is_student_owner(p_user_id uuid,p_student_id bigint)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.students where id=p_student_id and auth_user_id=p_user_id and status='active')
$$;

-- Resident requests may be submitted or withdrawn while pending. Decisions belong to staff.
alter policy visitors_insert_owner_or_admin on visitors with check (
 (student_id is null or exists(select from students s where s.id=visitors.student_id and s.building_id=visitors.building_id))
 and (app_can_admin_building(auth.uid(),building_id) or
   (app_is_student_owner(auth.uid(),student_id) and status='Pending' and entered_at is null
    and exited_at is null and decision_note is null and id_proof_note is null)));
alter policy visitors_update_owner_or_admin on visitors
 using(app_can_admin_building(auth.uid(),building_id))
 with check(app_can_admin_building(auth.uid(),building_id) and (student_id is null or
   exists(select from students s where s.id=visitors.student_id and s.building_id=visitors.building_id)));
alter policy room_requests_insert_owner on room_change_requests with check (
 status='Pending' and app_is_student_owner(auth.uid(),student_id)
 and exists(select from students s where s.id=room_change_requests.student_id
 and (room_change_requests.current_bed_id is null or s.bed_id=room_change_requests.current_bed_id)
 and (requested_unit_id is null or exists(select from units u where u.id=requested_unit_id and u.building_id=s.building_id))));
create policy room_request_withdraw on room_change_requests for delete to authenticated
 using(status='Pending' and app_is_student_owner(auth.uid(),student_id));
alter policy complaints_insert_owner on complaints with check(status='Unsolved' and app_is_student_owner(auth.uid(),student_id)
 and exists(select from students s where s.id=complaints.student_id and (complaints.building_id is null or s.building_id=complaints.building_id)
 and (complaints.unit_id is null or exists(select from beds b where b.id=s.bed_id and b.unit_id=complaints.unit_id))));
revoke update on complaints,room_change_requests from authenticated;
grant update(status) on complaints,room_change_requests to authenticated;
alter policy smart_rec_admin_all on smart_allocation_recommendations with check (
 app_can_admin_building(auth.uid(),building_id) and exists(select from students s where s.id=student_id
 and s.building_id=smart_allocation_recommendations.building_id)
 and (selected_bed_id is null or exists(select from beds b join units u on u.id=b.unit_id
 where b.id=selected_bed_id and u.building_id=smart_allocation_recommendations.building_id)));
revoke insert,update,delete on student_allocation_history from authenticated;

-- An operator-supplied Auth app_metadata payload is processed inside GoTrue's
-- user creation transaction. Any profile conflict rolls back the Auth insert.
create function hostel_private.provision_profile() returns trigger language plpgsql security definer set search_path='' as $$
declare p jsonb := new.raw_app_meta_data->'pg_provision'; actor public.admins; s public.students;
begin
 if p is null or (tg_op='UPDATE' and old.raw_app_meta_data->'pg_provision' is not null) then return new; end if;
 select * into strict actor from public.admins where auth_user_id=(p->>'actor')::uuid and is_active for share;
 if p->>'kind'='student' then
   select * into strict s from public.students where id=(p->>'student')::bigint for update;
   if s.status <> 'active' or s.auth_user_id is not null or new.email<>s.mobile||'@pg.local'
    or (actor.role<>'super' and (actor.assigned_building_id is null or s.building_id is distinct from actor.assigned_building_id))
    then raise exception 'Resident provisioning denied'; end if;
   update public.students set auth_user_id=new.id where id=s.id;
 elsif p->>'kind'='admin' and actor.role='super' and exists(select from public.installation_owner) then
   insert into public.admins(auth_user_id,username,name,mobile,role,assigned_building_id)
   values(new.id,new.email,p->>'name',p->>'mobile',(p->>'role')::public.admin_role,(p->>'building')::bigint);
 else raise exception 'Provisioning denied'; end if;
 return new;
end $$;
create trigger link_pg_profile after insert or update of raw_app_meta_data on auth.users for each row execute function hostel_private.provision_profile();
revoke execute on function hostel_private.provision_profile() from public, anon,authenticated,service_role;

revoke insert,update on students from authenticated;
grant insert(name,mobile,building_id,course,college_id,parent_mobile,branch,aadhaar_number,notes,status,
 dob,joining_date,emergency_contact_name,emergency_contact_relation,emergency_contact_mobile,is_veg,dietary_notes,sleep_schedule,study_habit),
 update(name,mobile,building_id,course,college_id,parent_mobile,branch,aadhaar_number,notes,status,
 dob,joining_date,emergency_contact_name,emergency_contact_relation,emergency_contact_mobile,is_veg,dietary_notes,sleep_schedule,study_habit) on students to authenticated;
-- Keep legacy helpers used by existing policies private to signed-in sessions.
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and (proname like 'app_%' or proname like 'check_%' or proname in ('recompute_unit_occupancy','trg_bed_after_change','set_updated_at')) loop
   execute format('revoke execute on function %s from public,anon',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
