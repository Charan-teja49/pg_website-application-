-- PG - Authorization hardening
-- Additive migration. Apply only after review in the target Supabase project.
-- Replaces permissive authenticated policies with ownership and admin scope checks.

create or replace function app_is_active_admin(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from admins
    where auth_user_id = p_user_id
      and is_active = true
  );
$$;

create or replace function app_is_super_admin(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from admins
    where auth_user_id = p_user_id
      and role = 'super'
      and is_active = true
  );
$$;

create or replace function app_can_admin_building(
  p_user_id uuid,
  p_building_id bigint
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from admins
    where auth_user_id = p_user_id
      and is_active = true
      and (
        role = 'super'
        or (p_building_id is not null and assigned_building_id = p_building_id)
      )
  );
$$;

create or replace function app_is_student_owner(
  p_user_id uuid,
  p_student_id bigint
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from students
    where id = p_student_id
      and auth_user_id = p_user_id
  );
$$;

create or replace function app_admin_can_student(
  p_user_id uuid,
  p_student_id bigint
)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from students s
    where s.id = p_student_id
      and app_can_admin_building(p_user_id, s.building_id)
  );
$$;

-- Core operational tables -------------------------------------------------

drop policy if exists "admins_read_auth" on admins;
drop policy if exists "admins_write_auth" on admins;
create policy "admins_read_self_or_super"
  on admins for select to authenticated
  using (auth_user_id = auth.uid() or app_is_super_admin(auth.uid()));
create policy "admins_write_super"
  on admins for all to authenticated
  using (app_is_super_admin(auth.uid()))
  with check (app_is_super_admin(auth.uid()));

drop policy if exists "students_read_auth" on students;
drop policy if exists "students_write_auth" on students;
create policy "students_read_owner_or_admin"
  on students for select to authenticated
  using (
    app_is_student_owner(auth.uid(), id)
    or app_admin_can_student(auth.uid(), id)
  );
create policy "students_insert_admin"
  on students for insert to authenticated
  with check (app_can_admin_building(auth.uid(), building_id));
create policy "students_update_admin"
  on students for update to authenticated
  using (app_can_admin_building(auth.uid(), building_id))
  with check (app_can_admin_building(auth.uid(), building_id));
create policy "students_delete_admin"
  on students for delete to authenticated
  using (app_can_admin_building(auth.uid(), building_id));

drop policy if exists "fee_structures_read_auth" on fee_structures;
drop policy if exists "fee_structures_write_auth" on fee_structures;
create policy "fees_read_owner_or_admin"
  on fee_structures for select to authenticated
  using (
    app_is_student_owner(auth.uid(), student_id)
    or app_admin_can_student(auth.uid(), student_id)
  );
create policy "fees_write_admin"
  on fee_structures for all to authenticated
  using (app_admin_can_student(auth.uid(), student_id))
  with check (app_admin_can_student(auth.uid(), student_id));

drop policy if exists "payments_read_auth" on payments;
drop policy if exists "payments_write_auth" on payments;
create policy "payments_read_owner_or_admin"
  on payments for select to authenticated
  using (
    app_is_student_owner(auth.uid(), student_id)
    or app_admin_can_student(auth.uid(), student_id)
  );
create policy "payments_write_admin"
  on payments for all to authenticated
  using (app_admin_can_student(auth.uid(), student_id))
  with check (app_admin_can_student(auth.uid(), student_id));

drop policy if exists "complaints_read_auth" on complaints;
drop policy if exists "complaints_write_auth" on complaints;
create policy "complaints_read_owner_or_admin"
  on complaints for select to authenticated
  using (
    app_is_student_owner(auth.uid(), student_id)
    or app_admin_can_student(auth.uid(), student_id)
  );
create policy "complaints_insert_owner"
  on complaints for insert to authenticated
  with check (
    app_is_student_owner(auth.uid(), student_id)
    and (
      building_id is null
      or building_id = (select s.building_id from students s where s.id = student_id)
    )
  );
create policy "complaints_update_admin"
  on complaints for update to authenticated
  using (app_admin_can_student(auth.uid(), student_id))
  with check (app_admin_can_student(auth.uid(), student_id));
create policy "complaints_delete_admin"
  on complaints for delete to authenticated
  using (app_admin_can_student(auth.uid(), student_id));

drop policy if exists "rcr_read_auth" on room_change_requests;
drop policy if exists "rcr_write_auth" on room_change_requests;
create policy "room_requests_read_owner_or_admin"
  on room_change_requests for select to authenticated
  using (
    app_is_student_owner(auth.uid(), student_id)
    or app_admin_can_student(auth.uid(), student_id)
  );
create policy "room_requests_insert_owner"
  on room_change_requests for insert to authenticated
  with check (
    app_is_student_owner(auth.uid(), student_id)
    and (
      current_bed_id is null
      or exists (
        select 1 from beds b
        where b.id = current_bed_id
          and b.student_id = student_id
      )
    )
    and (
      requested_unit_id is null
      or exists (
        select 1
        from units u
        join students s on s.id = student_id
        where u.id = requested_unit_id
          and u.building_id = s.building_id
      )
    )
  );
create policy "room_requests_update_admin"
  on room_change_requests for update to authenticated
  using (app_admin_can_student(auth.uid(), student_id))
  with check (app_admin_can_student(auth.uid(), student_id));
create policy "room_requests_delete_admin"
  on room_change_requests for delete to authenticated
  using (app_admin_can_student(auth.uid(), student_id));

-- Visitors ----------------------------------------------------------------

drop policy if exists "visitors_read_auth" on visitors;
drop policy if exists "visitors_write_auth" on visitors;
create policy "visitors_read_owner_or_admin"
  on visitors for select to authenticated
  using (
    (student_id is not null and app_is_student_owner(auth.uid(), student_id))
    or app_can_admin_building(auth.uid(), building_id)
  );
create policy "visitors_insert_owner_or_admin"
  on visitors for insert to authenticated
  with check (
    (
      student_id is not null
      and app_is_student_owner(auth.uid(), student_id)
      and building_id = (select s.building_id from students s where s.id = student_id)
    )
    or app_can_admin_building(auth.uid(), building_id)
  );
create policy "visitors_update_owner_or_admin"
  on visitors for update to authenticated
  using (
    app_can_admin_building(auth.uid(), building_id)
    or (
      student_id is not null
      and app_is_student_owner(auth.uid(), student_id)
      and status = 'Pending'
    )
  )
  with check (
    app_can_admin_building(auth.uid(), building_id)
    or (
      student_id is not null
      and app_is_student_owner(auth.uid(), student_id)
      and status = 'Pending'
    )
  );
create policy "visitors_delete_owner_or_admin"
  on visitors for delete to authenticated
  using (
    app_can_admin_building(auth.uid(), building_id)
    or (
      student_id is not null
      and app_is_student_owner(auth.uid(), student_id)
      and status = 'Pending'
    )
  );

-- Accommodation compatibility --------------------------------------------

drop policy if exists "units_read_public" on units;
create policy "units_read_anon"
  on units for select to anon
  using (true);
create policy "units_read_admin_or_student"
  on units for select to authenticated
  using (
    app_is_super_admin(auth.uid())
    or exists (
      select 1
      from admins a
      where a.auth_user_id = auth.uid()
        and a.is_active = true
        and a.role = 'building_staff'
        and a.assigned_building_id = units.building_id
    )
    or exists (
      select 1
      from students s
      where s.auth_user_id = auth.uid()
        and s.building_id = units.building_id
    )
  );

drop policy if exists "beds_read_public" on beds;
create policy "beds_read_admin_or_owner"
  on beds for select to authenticated
  using (
    exists (
      select 1
      from units u
      where u.id = beds.unit_id
        and app_can_admin_building(auth.uid(), u.building_id)
    )
    or (beds.student_id is not null and app_is_student_owner(auth.uid(), beds.student_id))
  );

drop policy if exists "buildings_write_auth" on buildings;
create policy "buildings_write_super"
  on buildings for all to authenticated
  using (app_is_super_admin(auth.uid()))
  with check (app_is_super_admin(auth.uid()));

drop policy if exists "units_write_auth" on units;
create policy "units_write_scoped_admin"
  on units for all to authenticated
  using (app_can_admin_building(auth.uid(), building_id))
  with check (app_can_admin_building(auth.uid(), building_id));

drop policy if exists "beds_write_auth" on beds;
create policy "beds_write_scoped_admin"
  on beds for all to authenticated
  using (
    exists (
      select 1 from units u
      where u.id = unit_id
        and app_can_admin_building(auth.uid(), u.building_id)
    )
  )
  with check (
    exists (
      select 1 from units u
      where u.id = unit_id
        and app_can_admin_building(auth.uid(), u.building_id)
    )
  );

-- Public room availability projection. It intentionally exposes no bed rows,
-- student IDs, student names, or contact information.
drop view if exists public_room_availability;
create view public_room_availability as
select
  u.id,
  u.building_id,
  u.type,
  u.label,
  u.capacity,
  u.occupied_count,
  u.vacancy_status,
  u.notes,
  u.created_at
from units u
where exists (
  select 1 from beds b where b.unit_id = u.id
);

-- PG-wide public reads remain public; writes are scoped to active admins.
drop policy if exists "announcements_write_auth" on announcements;
create policy "announcements_write_scoped_admin"
  on announcements for all to authenticated
  using (app_can_admin_building(auth.uid(), building_id))
  with check (app_can_admin_building(auth.uid(), building_id));

drop policy if exists "food_menu_write_auth" on food_menu;
create policy "food_menu_write_scoped_admin"
  on food_menu for all to authenticated
  using (app_can_admin_building(auth.uid(), building_id))
  with check (app_can_admin_building(auth.uid(), building_id));

-- Maintenance is a property/section expense, not a student-owned record.
drop policy if exists "maintenance_read_auth" on maintenance;
drop policy if exists "maintenance_write_auth" on maintenance;
create policy "maintenance_read_admin"
  on maintenance for select to authenticated
  using (app_can_admin_building(auth.uid(), building_id));
create policy "maintenance_write_admin"
  on maintenance for all to authenticated
  using (app_can_admin_building(auth.uid(), building_id))
  with check (app_can_admin_building(auth.uid(), building_id));

-- pg_config is a singleton property setting; only active super admins write it.
drop policy if exists "pg_config_write_admin" on public.pg_config;
create policy "pg_config_write_super"
  on public.pg_config for all to authenticated
  using (app_is_super_admin(auth.uid()))
  with check (app_is_super_admin(auth.uid()));

-- Aadhaar documents are admin-only; make the bucket private as well as policy-protected.
update storage.buckets
set public = false
where id = 'aadhaar';

drop policy if exists "aadhaar_select_public" on storage.objects;
drop policy if exists "aadhaar_insert_auth" on storage.objects;
drop policy if exists "aadhaar_update_auth" on storage.objects;
drop policy if exists "aadhaar_delete_auth" on storage.objects;
create policy "aadhaar_select_admin"
  on storage.objects for select to authenticated
  using (bucket_id = 'aadhaar' and app_is_active_admin(auth.uid()));
create policy "aadhaar_insert_admin"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'aadhaar' and app_is_active_admin(auth.uid()));
create policy "aadhaar_update_admin"
  on storage.objects for update to authenticated
  using (bucket_id = 'aadhaar' and app_is_active_admin(auth.uid()))
  with check (bucket_id = 'aadhaar' and app_is_active_admin(auth.uid()));
create policy "aadhaar_delete_admin"
  on storage.objects for delete to authenticated
  using (bucket_id = 'aadhaar' and app_is_active_admin(auth.uid()));
